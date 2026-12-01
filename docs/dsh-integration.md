# DeepSeek Harness 集成记录

## 验证基线

2026-12-01，npm 的 `latest` 和 `next` 均为 `@deepseek-ai/dsh@0.2.2-rc.5`，`alpha` 为独立的 `0.2.3-alpha.3`。此插件以已发布的 rc.5 为兼容基线。该版本要求 Node.js ≥24.9。官方仓库标签 `dsh-v0.2.2-rc.5` 对应提交 `9c2670d3bce5275e0d1610272958121af87787bb`。下文的源码路径均相对于此提交。[固定版本源码](https://github.com/deepseek-ai/deepseek-harness/tree/9c2670d3bce5275e0d1610272958121af87787bb) · [官方参考文档](https://deepseek-harness.github.io/deepseek-harness/en/reference/) · [扩展手册](https://deepseek-harness.github.io/deepseek-harness/en/reference/cookbook/extension-cookbook)

## 安装与加载

官方独立包范例在 `packages/preset/agent-preset/skills/dsh-doc/templates/decoration/`。npm 包的 `dsh.bundle.patch` 指向 Cordis 的 `insert` 行，`exports["."]` 是宿主入口，`exports["./client"]` 是 Web 入口。浏览器模块使用包名调用 `window.__ModuleLoader__.load({ id, factory(require) { … } })`，通过宿主提供的 `require('react')` 共享 React。`dsh.client.inject` 声明客户端模块的加载依赖。打包方式参见 `packages/client/tsdown.client.ts` 和官方模板中的 `client.js`。

## 原生时间线与持久化边界

`packages/client/ui-conversation/src/client/contract/conversation.ts` 定义 `ConversationNodeDefinition<State>`。定义按原生事件的稳定标识匹配，在 `start` 和 `update` 中折叠状态，向 Chat 目标输出独立节点。通过 `ctx.uiConversation.events.register(definition)` 和同一插件注册的 `conversation.chat.node` 键，DSH 负责定位及渲染。现有实现可参照 `packages/client/ui-goal/src/client/index.ts`。[Conversation 设计与示例](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/docs/subsystems/conversation.md)

官方示例也演示了由事件生产者扩展 `SessionEventMap`。仅扩充外部包的 TypeScript 类型不会更新已发布宿主的持久化事件目录。`appendPluginRecord` 虽然导出，但宿主明确将写入权限限定在上游 `packages/experimental/`。Inner Voices 使用已有会话事件作定位点，独立保存结构化观点。角色文本不进入主 Agent 的消息上下文，也不会引发新的用户输入或工具调用。[Session 约定](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/core/session/README.md#write-experimental-plugin-records)

`packages/client/connection/src/rpc.ts` 中的 `HostConnectionFetch.register(route): () => Promise<void>` 提供精确路径。只有已认证的 owner Peer 可以读取该类路由。用来读取角色消息的请求仍经 DSH Connection。共享会话中的非 owner 访问属于当前版本的限制。[Connection 契约](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/client/connection/README.md)

