// Browser half of btw-pro: renders the log-only `btw/answer` event as a chat
// node card. The node definition declares `btw-answer` (single-terminal
// family: the `commandId` is the stable id, every event is a start); the
// keyed `conversation.chat.node` row shows the card with a status badge, the
// answer or failure text, and an action that opens the side-question child
// session (its full transcript).
//
// Hand-written in the lazy-CJS bundle protocol (window.__ModuleLoader__.load
// with a factory returning cordis-plugin exports): no build step, no imports
// from dsh client packages beyond the preloaded runtime seed word.
window.__ModuleLoader__.load({
  id: 'btw-pro',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    var React = null
    try {
      React = require('react')
    } catch (error) {
      console.error(`[btw-pro] react unavailable: ${error}`)
    }

    // defineStore lives in the preloaded client runtime row; without it the
    // card registers store-less and hides the open action rather than dying.
    var runtime = null
    try {
      runtime = require('@deepseek-ai/dsh-client-runtime/client')
    } catch (error) {
      console.error(`[btw-pro] runtime unavailable: ${error}`)
    }

    var CSS = `
.btwp-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l);
  border-radius: 8px;
  background: var(--dsw-alias-surface-base);
}
.btwp-badge {
  align-self: flex-start;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.btwp-completed { color: var(--dsw-alias-state-positive); }
.btwp-failed { color: var(--dsw-alias-state-critical); }
.btwp-aborted { color: var(--dsw-alias-state-critical); }
.btwp-body {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  white-space: pre-wrap;
}
.btwp-open {
  align-self: flex-start;
  padding: 4px 10px;
  border: none;
  border-radius: 6px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-button-elevated-fill);
  cursor: pointer;
}
`

    var KIND_LABEL = { completed: '已完成', failed: '失败', aborted: '已中止' }
    var KIND_CLASS = { completed: 'btwp-completed', failed: 'btwp-failed', aborted: 'btwp-aborted' }

    /** One keyed definition per business event family; here a single terminal event. */
    var btwDefinition = {
      kind: 'btw-answer',
      target: 'chat',
      match: (event) => {
        if (event.type !== 'btw/answer') return null
        return { id: String(event.data.commandId), role: 'start' }
      },
      start: (_context, match) => ({
        kind: match.event.data.kind,
        ...match.event.data.text === undefined ? {} : { text: match.event.data.text },
        ...match.event.data.errorText === undefined ? {} : { errorText: match.event.data.errorText },
        childSessionId: String(match.event.data.childSessionId),
      }),
      // Single-terminal family: no later event updates the state.
      update: (context) => context.state,
      publication: () => 'immediate',
      buildLocationData: () => null,
      buildViewNode: (context) => {
        if (context.state === undefined) return null
        return {
          key: context.key,
          kind: 'btw-answer',
          id: context.id,
          target: 'chat',
          anchorSeq: context.start?.event.seq ?? context.matches[0]?.event.seq ?? 0,
          location: context.start?.location ?? context.matches[0]?.location ?? { kind: 'unresolved' },
          visibility: 'visible',
          data: context.state,
        }
      },
    }

    /** The card: status badge, answer/failure text, open-child action. */
    function BtwAnswerCard(props) {
      if (React === null) return null
      var data = props.node.data
      var actions = props.actions
      var body = data.kind === 'completed'
        ? data.text ?? ''
        : data.errorText ?? KIND_LABEL[data.kind]
      var children = [
        React.createElement('span', {
          key: 'badge',
          className: 'btwp-badge ' + (KIND_CLASS[data.kind] ?? ''),
        }, KIND_LABEL[data.kind]),
        React.createElement('p', { key: 'body', className: 'btwp-body' }, body),
      ]
      if (actions && typeof actions.open === 'function') {
        children.push(React.createElement('button', {
          key: 'open',
          type: 'button',
          className: 'btwp-open',
          onClick: () => { actions.open(data.childSessionId) },
        }, '打开子会话'))
      }
      return React.createElement('div', { className: 'btwp-card' }, ...children)
    }

    function createBtwCardStore(openSession) {
      if (runtime === null || typeof runtime.defineStore !== 'function') return null
      return runtime.defineStore({
        init: () => ({}),
        actions: {
          open: (_draft, childSessionId) => { openSession(childSessionId) },
        },
      })
    }

    function apply(ctx) {
      // conversationEvents/slots/sessions are web-only: ride a scoped inject
      // exactly as the host half takes commands, so nothing blocks activation.
      if (typeof ctx.inject === 'function') {
        ctx.inject(['conversationEvents', 'slots', 'sessions'], (scope) => {
          try {
            if (typeof scope.conversationEvents.register === 'function') {
              scope.effect(() => scope.conversationEvents.register(btwDefinition), 'btw-pro: definition')
            }
          } catch (error) {
            console.error(`[btw-pro] node definition skipped: ${error}`)
          }
          try {
            var store = createBtwCardStore((childSessionId) => {
              try {
                scope.sessions.open(childSessionId)
              } catch (error) {
                console.error(`[btw-pro] open child session failed: ${error}`)
              }
            })
            scope.slots.inject('conversation.chat.node', () => scope.slots.register({
              name: 'conversation.chat.node',
              key: 'btw-answer',
              ...store === null ? {} : { store, locale: 'conversation' },
            }, BtwAnswerCard))
          } catch (error) {
            console.error(`[btw-pro] chat node row skipped: ${error}`)
          }
        })
      }
      if (typeof ctx.effect === 'function' && typeof document !== 'undefined') {
        ctx.effect(() => {
          const el = document.createElement('style')
          el.setAttribute('data-plugin', 'btw-pro')
          el.textContent = CSS
          document.head.append(el)
          return () => { el.remove() }
        }, 'btw-pro: styles')
      }
    }

    exports.apply = apply
    return module.exports
  },
})
