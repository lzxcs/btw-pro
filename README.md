# btw-pro

## 安装（Install）

需要 DSH（DeepSeek Harness）与 `web` profile（`dsh web`）：

```bash
# 1. 安装插件（pnpm git 依赖）
dsh plugin --profile web add github:lzxcs/btw-pro
```

```yaml
# 2. 在 ~/.dsh/profiles/web/cordis.patch.yml 末尾追加注入块：
- insert:
    - id: btw-pro
      name: 'btw-pro'
```

```bash
# 3. 重启 DSH Web（托盘菜单 → DSH Web 重启），浏览器 Ctrl+F5 刷新页面
```

卸载：`dsh plugin --profile web remove btw-pro`，并删掉 `cordis.patch.yml` 中的注入块。


`/btw <问题>` 旁路问答插件：在不打断当前会话（含正在流式输出/思考中）的前提下，基于当前上下文回答你顺手想问的问题。

## 用法

在对话输入框输入：

```
/btw 这个函数在做什么？
```

- 宿主侧立即渲染主会话**进行中轮次**的快照（截至调用时刻，含字节预算截断与"不可信数据"标注），fork 一个子会话携带快照 + 问题回答；
- 子会话完成后，答案以**普通命令结果行**（`command/run` + `command/done` 配对，名字「旁答」）追加到主会话，**不进入主模型上下文**；使用 harness 已知事件类型，历史重放在任何构建上均安全；
- 完整过程保存在子会话（侧栏会话列表可见，标题 `btw <问题>`），主会话行文本超 16384 字符时截断并提示。

## 配置

在 profile 的 `cordis.patch.yml` 该行内可选：

```yaml
- id: btw-pro
  name: 'btw-pro'
  config:
    provider: fork          # 子代理 provider 名（默认 fork）
    maxSnapshotBytes: 32768 # 快照 UTF-8 字节预算（默认 32768；≤0 时报错）
    persona: '旁答助手'     # 可选子代理 persona
```

## 组件

- `lib/index.js` — 宿主侧：`/btw` 命令（`commands`）、快照渲染、fork 编排、答案命令行追加。
- `lib/client.js` — 浏览器侧：兼容旧日志的 `btw-answer` 聊天节点卡片（`conversation.chat.node`），打开子会话走 `sessions.open`；新版本不再写该事件。
- `tools/repair-ignorable.mjs` — 一次性修复脚本：给旧版本写入的 `btw/answer` 事件补 `ignorable: true` 信封标记，使历史日志可在不识别该类型的 harness 上加载（自动备份，只改写含该事件的 frame）。

## 卸载

删除 `cordis.patch.yml` 中的 `btw-pro` 块，然后：

```sh
pnpm remove btw-pro
```
