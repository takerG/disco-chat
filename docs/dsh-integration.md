# DeepSeek Harness 集成记录

## 验证基线

2026-12-01，npm 的 `latest` 和 `next` 均为 `@deepseek-ai/dsh@0.2.2-rc.5`，`alpha` 为独立的 `0.2.3-alpha.3`。此插件以已发布的 rc.5 为兼容基线。该版本要求 Node.js ≥24.9。官方仓库标签 `dsh-v0.2.2-rc.5` 对应提交 `9c2670d3bce5275e0d1610272958121af87787bb`。下文的源码路径均相对于此提交。[固定版本源码](https://github.com/deepseek-ai/deepseek-harness/tree/9c2670d3bce5275e0d1610272958121af87787bb) · [官方参考文档](https://deepseek-harness.github.io/deepseek-harness/en/reference/) · [扩展手册](https://deepseek-harness.github.io/deepseek-harness/en/reference/cookbook/extension-cookbook)

## 安装与加载

官方独立包范例在 `packages/preset/agent-preset/skills/dsh-doc/templates/decoration/`。npm 包的 `dsh.bundle.patch` 指向 Cordis 的 `insert` 行，`exports["."]` 是宿主入口，`exports["./client"]` 是 Web 入口。浏览器模块使用包名调用 `window.__ModuleLoader__.load({ id, factory(require) { … } })`，通过宿主提供的 `require('react')` 共享 React。`dsh.client.inject` 声明客户端模块的加载依赖。打包方式参见 `packages/client/tsdown.client.ts` 和官方模板中的 `client.js`。

## 原生时间线与持久化边界

`packages/client/ui-conversation/src/client/contract/conversation.ts` 定义 `ConversationNodeDefinition<State>`。定义按原生事件的稳定标识匹配，在 `start` 和 `update` 中折叠状态，向 Chat 目标输出独立节点。通过 `ctx.uiConversation.events.register(definition)` 和同一插件注册的 `conversation.chat.node` 键，DSH 负责定位及渲染。现有实现可参照 `packages/client/ui-goal/src/client/index.ts`。[Conversation 设计与示例](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/docs/subsystems/conversation.md)

官方示例也演示了由事件生产者扩展 `SessionEventMap`。仅扩充外部包的 TypeScript 类型不会更新已发布宿主的持久化事件目录。`appendPluginRecord` 虽然导出，但宿主明确将写入权限限定在上游 `packages/experimental/`。Inner Voices 使用已有会话事件作定位点，独立保存结构化观点。角色文本不进入主 Agent 的消息上下文，也不会引发新的用户输入或工具调用。[Session 约定](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/core/session/README.md#write-experimental-plugin-records)

`packages/client/connection/src/rpc.ts` 中的 `HostConnectionFetch.register(route): () => Promise<void>` 提供精确路径。只有已认证的 owner Peer 可以读取该类路由。用来读取角色消息的请求仍经 DSH Connection。共享会话中的非 owner 访问属于当前版本的限制。[Connection 契约](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/client/connection/README.md)

## 已验证接口

| 用途 | 发布版接口与时序 | 上游源码 |
| --- | --- | --- |
| 初始化与卸载 | 宿主 `apply(ctx: Context, config)` 可返回 Promise。`ctx.on(...)`、`commands.register(...)`、精确 Fetch 路由和客户端 slot 均属对应的 Cordis fiber。`ctx.effect(() => disposer, label)` 在卸载时取消模型请求并关闭插件所持存储。 | `vendor/cordis/`、`packages/client/connection/src/rpc-host.ts`、`packages/interaction/commands/src/index.ts` |
| 输入与会话生命周期 | `ctx.on('session/event', (session, event) => void)` 同步接收已提交事件。`session.id` 表示会话，`event.seq` 是其持久序号。`turn/start` 提供数字 turn。`user/message` 同时满足 `surfaceOp === 'append'` 与 `data.source.kind === 'user'` 时处理。监听器仅安排异步工作。子 Agent 会话跳过。 | `packages/core/session/src/{index,types}.ts`、`packages/core/agent-loop/src/agent.ts` |
| 启动、恢复与释放 | `session/created` 也用于恢复后的接管，既有事件不会重新广播。插件按需建立运行时引用，历史由客户端按序号读取。`session/disposed` 清理进程内任务并保留磁盘数据。 | `packages/core/session/src/index.ts`、`packages/core/session/README.md` |
| Turn 取消和模型选择 | `ctx.on('agent/pre-step', ({agent,turn,signal,modelSelection}, next) => next())` 提前取得同一 Turn 的 AbortSignal 和模型路由。正常 `turn/end` 后已发起的检定可以在原位置完成。新 Turn、取消、会话关闭和插件卸载都会终止过期工作。 | `packages/core/agent/src/runtime-types.ts`、`packages/core/agent-loop/src/agent.ts` |
| 上下文 | `session.deriveMessages()` 取得宿主派生历史。从触发消息之前，只选最近六条公开的真实用户/助手文本，每条最多 600 个字符。主动检定在命令发生时取上下文。 | `packages/core/session/src/index.ts`、`packages/core/session/README.md` |
| 辅助模型请求 | `ctx.llm.prepareCall(config, signal, configure?)` 复用所选 provider 和 model。`call.stream({...call.config, system, messages, purpose, signal})` 输出异步 chunks。用 `BlockAssembler` 只取成功结束的完整文本。注册两个 purpose，输入使用 request-only 用户文本。 | `packages/llm/llm/src/{index,types,assembler}.ts`、`packages/session/session-title-llm/src/index.ts` |
| 数据最小化 | 额外请求只带本插件提示、有限对话与必要角色信息。省略工具集和可选 `sessionId`。官方 DeepSeek 日志扩展可依据该 ID 附加完整会话记录，真实传输测试检查了辅助请求不含该字段诱发的 `dsh_session_log`。卡片文本仅保存在插件自己的历史中。 | `packages/session/session-log-deepseek/src/index.ts`、`packages/llm/llm/src/types.ts` |
| 主动命令 | `ctx.commands.register({name, description, input, handler})`。DSH 在调用 handler 前写 `command/run`，在结束时写 `command/done`。通过 `commandId` 关联真实命令与 seq。`agent.model.current()`、`ctx.agents.turnBoundaryOf(session).lastTurn` 可用于恢复后的主动检定。命令本身不会启动宿主模型回合。 | `packages/interaction/commands/src/{index,types}.ts`、`packages/core/agent/src/{index,model-selection}.ts` |
| 角色数据与并发 | `await ctx.storageDomain.open(defineDomain(...))` 使用 `inner_voices` 域、schemaVersion 1、per-record 布局。单个会话记录校验失败时恢复该会话的默认状态。整个存储域无法打开时只记录固定错误码并跳过本插件初始化，宿主仍可启动。启用状态、等级、次数、冷却、调用计数及已经展示的观点按会话保存。对同一会话的首次创建和后续读改写共用一条写队列。宿主确认持久化后才返回角色卡片。 | `packages/storage/storage-domain/src/{index,spec,domain}.ts`、`packages/bundle/base/cordis.patch.yml` |
| Chat 布局和顺序 | `ConversationNodeDefinition.match/start/update/buildViewNode` 按真实 `user/message` 或 `/voices check` 的 `command/run` 定位。采用 `anchorSeq = seq + 0.1`、`groupTree: 'turn'`、`visibility: 'visible'`。同一触发点内的每个角色是具有稳定 ID 的独立卡片。默认工作详情折叠时也可见。 | `packages/client/ui-goal/src/client/goal-command-input.ts`、`packages/client/ui-chat/src/client/contract/group-tree.ts`、`packages/client/ui-chat/src/client/chat/ChatView.module.css` |
| 图像和外观 | Web 包内嵌 24 幅技能肖像和九幅物件画。卡片依据消息中的角色外观和客串信息在本地选图。快照保留当时的名称、色值、肖像 ID 与显示选项，角色删除后仍能回放历史文字。角色内容作为 React 文本渲染。 | `packages/client/tsdown.client.ts`、`packages/client/ui-chat/src/client/contract/slots.ts` |

`system-prompt/assemble` 属于主 Agent 系统提示组装，`agent/turn-stopping` 可影响是否继续执行，`agent/assistant-stream` 用于助手的流式输出。MVP 使用独立、无工具的辅助模型调用。整个实现无需 steering、subagent 或修改宿主源码。[官方生命周期与扩展示例](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/docs/cookbook/extension-cookbook.md)

## PoC 与阶段验收

| 阶段 | 实际检查 |
| --- | --- |
| 0 | 提交 `a7255be`。编译宿主和 Web 两个入口，通过模块加载及事件选择测试。用发布版 CLI 将 tgz 加入空的 Web profile，在真实 Chrome 输入架构问题。固定的「Logic · 逻辑」含可解码的肖像、检定类型及独立台词。主助手回复共存。刷新仍仅一条。首次实验曾被工作详情隐藏，加上公开的 `groupTree` 字段后重新验证。 |
| 1 | 提交 `7f52318`。构建六个角色配置和六张画像。从该提交打包并独立安装，再次通过原生对话与刷新验收。注册表和渲染测试检查了六张不同的图像、名称、色值、长文本、无效自定义角色和外观选项。 |
| 2 | 构建通过。固定模型与随机源覆盖不同情境、低相关、空输出、分数排序、重复视角、冷却、并发预算、超时及非结构化输出。浏览器真实经过 DSH 模型适配器，问候未发附加请求。复杂输入产生一次 Route 和一次 Generate。 |
| 3 | 构建通过。真实 `/voices check` 独立产生一次 Generate。切换开关并调整等级后，完全退出并重新启动同一临时 profile，原会话恢复两条历史卡片和相同设置。第二个会话按初始配置运行。 |
| 4 | 类型检查、发布包导入、核心和宿主生命周期测试，以及由 `npm run test:e2e` 驱动的安装、启动、浏览器与重启验证。浏览器测试使用真实主机和本地模型响应服务，可重复检验取消、恢复、调用数及实际模型请求内容。 |

## 体验限制与后续验证

- 宿主原生保存的消息提供时间线定位，插件存储保存观点。重开原会话可恢复。宿主的日志导出、跨安装复制或分叉不会自动复制插件存储。保留原会话及其插件存储即可回看。
- 一个触发事件最多有两条角色卡片，共享一个原生 Conversation Node。取得完整、通过校验的输出后一次显示。失败、超时、无新观点和过期响应会保持安静。客户端读取遇到故障时仍可使用宿主聊天，刷新原会话可重读已保存内容。
- Web Chat 面向当前 DSH owner。Trajectory、终端以及共享访问者未提供对应的角色视图。
- 配置只开放 MVP 已接入的事件。工具、步骤级触发和流式角色台词属于后续范围。模型选角与提示词承担语义去重，核心额外过滤重复角色和规范化后一致的观点。这些措施无法保证识别所有同义改写。
- 同一会话保留已经展示的台词和预算元数据，随着对话增长，对该会话单条持久化记录的更新成本会增加。`/voices reset` 可清空该会话插件数据。
- E2E 使用本地确定性模型服务。内容质量、真实模型延迟和默认阈值需要在目标模型及代表性对话上继续评估。

Web 组件通过 `ctx.sessions.binding(sessionId).eventSource` 观察已完成的 `/voices reset`。只有同一命令的成功 `command/done` 会清除该序号之前已挂载的卡片。真实浏览器验证了即时清除、后续新卡片和刷新结果。`packages/api/session-controller/src/client/` 定义会话绑定与事件窗口；`packages/client/ui-chat/src/client/` 有使用该绑定的官方实现。

最终浏览器测试还同时运行了两个真实 DSH 会话。在页面点击 Stop 后，延迟的模型 HTTP 请求终止，另一会话的主助手正常完成。匿名读取已知观点路径受到 DSH 拒绝。确定性回归截图默认保存在工作区 `test-results/inner-voices-fixture.png`。

## v0.2.0 角色、客串及真机文案验收

`src/core/registry.ts` 加载游戏稿第 2 页的四类 24 项技能并解析历史别名。`src/core/model.ts` 在原有 Route、Generate 两次调用中完成选角和写作。`src/core/selection.ts` 校验临时角色所依附的原词并限制每个事件至多一个。`src/message.ts` 的可选 `guest: {name, anchor}` 与文案一起持久化。`src/renderer/card.ts` 显示「临时名 · 所属技能」。历史卡使用当时保存的名称。开关、等级、冷却都归属于固定技能。表和命令示例见[角色表](voice-catalog.zh.md)。

真实验收在发布版 DSH Web 0.2.2-rc.5 的独立 profile 安装 tgz，用原生输入框提交每条 query，通过插件历史接口和浏览器内实际渲染的卡片逐字核对。主对话与插件均通过真实模型服务，验收关闭宿主工具。为复用本机旧版 DSH 已配置的模型，验收进程通过仅监听回环地址的桥接调用官方 `@deepseek-ai/dsh-llm-deepseek@0.1.0-rc.6` 的 `ctx.llm.stream()`，由该适配器向官方端点请求 `deepseek-v4-flash`。旧适配器仅在验收进程内运行。已配置当前 DSH 的用户直接沿用 Web 当前会话模型。原始 query、预期、实测台词、沉默原因和截图见[逐条验收](voice-copy-live.zh.md)。

## 头像与历史卡片

0.2.6 的 Web 客户端内嵌 33 幅 JPEG。24 项固定技能使用中文文本汇编第 2 页的技能面板原图，冰箱使用第 628 页的冰熊冰箱插图，其余八种物件沿用项目自制图。升级后，历史卡片按已保存的肖像 ID 显示新版图像。[头像来源与制作记录](../assets/portraits/art-direction.md)

`src/core/portraits.ts` 先用 `guest.name` 找物件，再用 `guest.anchor` 中的原文匹配。两者都无法确定物件时，返回所属角色的肖像。自定义角色在注册时解析肖像 ID，新消息用 `visual.portrait` 保存该选择。旧消息缺少肖像 ID 时，渲染器仍可用已有的角色 ID 和保存的名字选图。`src/renderer/portraits.ts` 将这些 ID 映射到随包内嵌的 JPEG。历史回放也使用本地规则，无需调用模型或请求图片服务。[头像 ID 与匹配顺序](voice-catalog.zh.md#头像库)


## v0.2.5 主回复风格

宿主在每次主模型步骤组装系统提示时传入 `agent`、`scope` 和 `modelSelection`。插件通过可选的 `systemPrompt` 服务注册一个独立的 `section`，将固定的风格说明与宿主 persona 组合。会话原有的模型、工具、审批及回答格式继续由宿主管理。该段只含写作说明；卡片仍由独立的路由及生成请求产生。主回复风格本身增加一段输入，不产生额外模型调用。[宿主调用](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/core/agent-loop/src/agent.ts#L300) · [系统提示注册与组装](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/core/system-prompt/src/index.ts)

以前的卡片截图是在一个指定简短作答、设置了 `complete: true` 的验收 persona 中录制的。DSH 最终只保留标记为完整的系统提示段。此次主回复对照使用可组合的中文 persona，开关两组共用同一设置。DeepSeek 适配器在已有对话中可保留首次系统提示，并以历史中的新系统消息更新有效提示。切换 `/voices off` 后从下一次主请求起生效，已生成的文字照常保留。[提示快照](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/core/agent-loop/src/runtime-context.ts#L99) · [DeepSeek 消息序列化](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/llm/llm-deepseek/src/serialize.ts#L106)

缺少 `systemPrompt` 服务时仍可使用卡片；显式完整 persona 的用户可在其配置中选择可组合模式。[宿主 persona 实现](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/preset/persona/src/index.ts) · [原文分析和验收](main-reply-style.zh.md)

## 0.2.7 Desktop 普通消息检定

在 DSH Desktop 0.2.2-rc.5 的独立 profile 中用已配置的 `@deepseek-ai/dsh-llm-pi-ai` OpenAI Completions 路由复现。普通消息描述团建后衣服沾了烟味。旧版一次路由在 6.1 秒时耗尽 500 个输出 token，只返回推理，正文为空，宿主报告 `max-tokens`。另一次在 5.3 秒选中角色，生成台词时达到 8 秒总时限。两次主回复均能独立完成。原生模型流的结束原因和内容块由 `dsh-llm-pi-ai/src/stream.ts` 映射，插件在 `src/adapters/dsh/model.ts` 读取。

`generation.maxOutputTokens` 的默认值提高到每次请求 1600，`generation.timeoutMs` 的默认值提高到每次检定合计 45000 毫秒。模型仍可返回沉默，用户显式设置的上限仍生效。相同模型和普通消息在新限额下完成了选角、发言和原生卡片渲染。开启插件调试后，`voice.skipped.reason` 可区分 `max-tokens`、`timeout` 和 `cancelled`。

## 0.2.8 先显示本轮角色卡，再显示主回复

`dsh-agent-loop/src/agent.ts` 在 `user/message` 获得序号后才分派当前步骤的模型流。插件通过公开的 `llm/stream` 钩子让本会话的主请求等待该轮被动检定，主回复仍使用宿主的原生流式渲染。两张卡片属于同一批结果。问候、本会话关闭角色、选角沉默、检定失败或达到时限时均可继续主回复。每次等待最多使用配置的 `generation.timeoutMs`。辅助请求、标题、其他会话及没有新检定的步骤照常运行。

`dsh-llm/src/call-config.ts` 用模块内的 WeakSet 标记原生 Agent 请求。Electron 的内置模型模块和独立安装的插件有时各持一份实例。Desktop 中也可通过主请求同时携带的本会话 `agent/pre-step` 信号、会话工具历史和缺省 `purpose` 识别。已在 Electron 上观察到真实标题使用独立信号和 `session-title` 用途，角色选角和生成也有各自的用途。

落库时间早于卡片绘制。Web 和 Desktop 的角色节点在读取本轮台词时，仅暂缓显示同一聊天视图中锚点之后、相同回合的主回复。非空卡片提交后留出一帧绘制，再放开主回复。定位使用 DSH 0.2.2-rc.5 的 `ChatNodeSeat.tsx` 和 `ChatGroupSeat.tsx` 上的 `data-chat-turn`、`data-chat-flow-kind`、`data-chat-group-key`。宿主升级若改变这些标记，应重跑逐帧验收。读取失败立即放行。浏览器读取超过 65 秒也会放行，该上限覆盖可配置的 60 秒检定与传输余量。已结束回合的历史主回复在回放时直接可读。

浏览器回归在快速主回复下刻意延迟生成及历史 HTTP 回包，按渲染帧比较完整角色台词与主回复首段可见文字。对照覆盖问候、模型返回沉默、无效输出、读取失败、停止生成和不同会话。Desktop 另用真实模型验证一张卡、两张卡和沉默三种结果。
