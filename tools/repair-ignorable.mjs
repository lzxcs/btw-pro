#!/usr/bin/env node
/**
 * One-off repair for session logs written by btw-pro v1.0.0: the plugin
 * appended `btw/answer` events without the envelope's `ignorable` marker, and
 * a harness build that does not know the type refuses to interpret such a log
 * (SessionFormatUnsupportedError on history load).
 *
 * The marker is the sanctioned tolerance slot: an unknown event type carrying
 * `ignorable: true` is preserved through load and delivered to the client, so
 * the answers stay visible in history instead of being dropped.
 *
 * The script rewrites only the zstd frames that contain `btw/answer` events
 * (all other frames are copied byte-for-byte), backs up each modified file
 * next to it, and prints per-file counts. Idempotent: already-marked events
 * are left untouched.
 *
 * Usage:
 *   node repair-ignorable.mjs [sessionsRoot]
 *
 * Defaults to $DSH_HOME/sessions (or C:\Users\<user>\.dsh\sessions on Windows).
 */

import { createRequire } from 'node:module'
import { readdir, readFile, writeFile, rename, copyFile, stat } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { homedir } from 'node:os'

const require = createRequire(import.meta.url)
const z = require('node:zlib')

const ZSTD_MAGIC = Buffer.from([0x28, 0xB5, 0x2F, 0xFD])

function framesOf(buffer) {
  const offsets = []
  let index = buffer.indexOf(ZSTD_MAGIC, 0)
  while (index >= 0) {
    offsets.push(index)
    index = buffer.indexOf(ZSTD_MAGIC, index + 1)
  }
  return offsets.map((start, i) => ({ start, end: offsets[i + 1] ?? buffer.length }))
}

function decodeFrames(buffer) {
  return framesOf(buffer).map(frame => ({ ...frame, text: z.zstdDecompressSync(buffer.subarray(frame.start, frame.end)).toString('utf8') }))
}

/** Mark btw/answer envelopes ignorable; returns { text, changed, count }. */
function repairFrameText(text) {
  const lines = text.split('\n')
  let changed = false
  let count = 0
  const out = lines.map((line) => {
    if (line.trim() === '') return line
    let event
    try {
      event = JSON.parse(line)
    } catch {
      return line
    }
    if (event?.type === 'btw/answer' && event.ignorable !== true) {
      event.ignorable = true
      changed = true
      count += 1
      return JSON.stringify(event)
    }
    return line
  })
  return { text: out.join('\n'), changed, count }
}

function encodeFrames(frames) {
  return Buffer.concat(frames.flatMap((frame) => {
    if (frame.raw !== undefined) return [frame.raw]
    return [z.zstdCompressSync(Buffer.from(frame.text, 'utf8'))]
  }))
}

async function* walkSessions(root) {
  const entries = await readdir(root, { withFileTypes: true })
  for (const entry of entries) {
    const path = join(root, entry.name)
    if (entry.isDirectory()) {
      yield* walkSessions(path)
    } else if (entry.isFile() && entry.name.startsWith('session') && entry.name.endsWith('.jsonl.zstd')) {
      yield path
    }
  }
}

async function main() {
  const sessionsRoot = process.argv[2]
    ?? join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'sessions')
  let verified = 0
  let failures = 0
  for await (const path of walkSessions(sessionsRoot)) {
    const buffer = await readFile(path)
    if (buffer.indexOf(ZSTD_MAGIC, 0) < 0) continue
    const frames = decodeFrames(buffer)
    const repaired = frames.map(frame => {
      const { text, changed, count } = repairFrameText(frame.text)
      return { ...frame, text, changed, count }
    })
    const total = repaired.reduce((sum, frame) => sum + frame.count, 0)
    if (total === 0) continue
    const backup = `${path}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
    await copyFile(path, backup)
    const encoded = encodeFrames(repaired.map(frame => frame.changed
      ? { text: frame.text }
      : { raw: buffer.subarray(frame.start, frame.end) }))
    // Parsing/rewrite self-check before replacing the file: every line of the
    // repaired plaintext must still parse, and each btw/answer event marked.
    const selfCheck = decodeFrames(encoded).flatMap(frame => frame.text.split('\n'))
      .filter(line => line.trim() !== '')
      .map(line => JSON.parse(line))
    const marked = selfCheck.filter(event => event?.type === 'btw/answer')
    if (marked.length !== total || marked.some(event => event.ignorable !== true)) {
      console.error(`[repair] self-check FAILED for ${path} — left on disk untouched (backup kept)`)
      failures += 1
      continue
    }
    const tmp = `${path}.tmp-${process.pid}`
    await writeFile(tmp, encoded)
    await rename(tmp, path)
    verified += 1
    console.log(`[repair] ${path}: ${total} btw/answer event(s) marked ignorable; backup ${basename(backup)}`)
  }
  console.log(`[repair] done: ${verified} file(s) repaired, ${failures} failure(s).`)
  if (failures > 0) process.exitCode = 1
}

await main()
