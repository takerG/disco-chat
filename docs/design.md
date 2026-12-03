# Inner Voices — 需求与技术设计文档

**版本：** v0.1.0  
**项目类型：** DeepSeek Harness Plugin  
**项目名称：** Inner Voices  
**中文名称：** 内在之声  
**开发语言：** TypeScript  
**目标阶段：** MVP

---

> 2026-12-02 更新：v0.2.0 将 MVP 的六个角色扩展为中文游戏稿的四组 24 项技能。六个 ID 继续兼容已有会话。被动检定也可以让一个有原文依据的临时角色借某项技能发言。以下保留 v0.1 设计基线，当前枚举和行为见[角色表](voice-catalog.zh.md)和[宿主集成记录](dsh-integration.md)。

## 1. 项目背景

Inner Voices 是一个受《极乐迪斯科》（Disco Elysium）启发的 Agent 认知交互增强插件。

《极乐迪斯科》的核心对话机制之一，是将人物的不同认知能力具象化为拥有独立人格、语言风格、价值判断和视觉形象的角色。这些角色会根据当前情境，通过主动或被动技能检定介入对话，提供观察、建议、质疑、直觉，甚至相互矛盾的观点。

Inner Voices 希望将这种交互机制引入通用 AI Agent。

用户安装插件后，宿主 Agent 原有的工具调用、代码编辑、任务执行、上下文管理等能力保持不变，但在用户与 Agent 的交互过程中，会出现不同的认知角色。

这些角色不是传统意义上的多 Agent 工作团队，而是宿主 Agent 的不同认知侧面。

项目的核心定位是：

**A pluggable cognitive interaction layer for AI agents.**

一个可插拔的 Agent 认知交互层。

---

## 2. 产品目标

### 2.1 核心目标

- 将《极乐迪斯科》式认知角色对话引入 DeepSeek Harness。
- 根据上下文动态判断哪些认知角色应该介入。
- 支持主动检定和被动检定。
- 通过独立的头像、颜色、角色名称和消息组件呈现角色发言。
- 保留宿主 Agent 原有的全部工作能力。
- 允许用户配置、启用、禁用认知角色。
- 为未来接入其他 Agent Harness 保留架构扩展能力。

### 2.2 非目标

MVP 阶段不实现以下功能：

- 独立聊天客户端。
- 修改或 Fork DeepSeek Harness 核心源码。
- 完整复刻《极乐迪斯科》的 24 项技能。
- 每个认知角色拥有独立且持续运行的 Agent Loop。
- 复杂多 Agent 辩论系统。
- 向量数据库及长期记忆系统。
- 自动人格训练。
- 强化学习。
- 角色升级经济系统。
- 语音及 TTS。
- Codex、Claude Code、Pi 等其他平台适配。
- 游戏原版美术资源的直接复制和分发。

第一版应重点验证认知角色的介入时机、对话质量及视觉表现。

---

## 3. 产品设计原则

### 3.1 认知角色不是工作角色

传统 Agent Subagent 通常以任务分工为目的：

- Research Agent
- Coding Agent
- Review Agent
- Testing Agent

Inner Voices 的角色则以认知方式为区分：

- 逻辑
- 直觉
- 野心
- 警觉
- 共情
- 意志

它们不会直接接管任务，也不应默认拥有执行工具的权限。

它们提供的是不同的观察角度、认知倾向和判断。

### 3.2 角色不应该每轮都发言

避免以下机械式交互：

用户提出问题，六个角色依次发言，最后由主 Agent 汇总。

角色介入必须具有上下文相关性。

普通问题可以完全不触发认知角色。

当用户提出重要决策、存在明显风险、出现认知冲突或发现具有价值的潜在线索时，角色才应该介入。

### 3.3 角色允许存在偏见

角色并非全知且正确。

例如：

- 逻辑可能导致过度分析。
- 野心可能低估风险。
- 警觉可能导致过度保守。
- 直觉可能做出缺乏证据的联想。
- 共情可能过度考虑他人的感受。
- 意志可能忽略情绪和现实限制。

角色的偏见是其人格的一部分，但不能将缺乏证据的判断包装成事实。

### 3.4 主 Agent 保持独立

认知角色提供观点，而非替代宿主 Agent。

主 Agent 仍然负责：

- 理解用户需求。
- 进行任务规划。
- 调用工具。
- 执行任务。
- 验证结果。
- 给出最终回应。

角色发言不能绕过工具权限、审批机制和宿主安全规则。

### 3.5 沉默也是合理结果

当没有认知角色能够提供新的、有价值的信息时，插件不应该产生任何额外消息。

---

## 4. MVP 角色系统

第一版实现六个原创认知角色。

### 4.1 逻辑 — Logic

- ID：`logic`
- 分类：Intellect
- 主题颜色：`#638EBD`
- 核心能力：因果分析、事实判断、逻辑推导。
- 人格：冷静、准确、克制。
- 偏见：过度追求证据及确定性。

适合介入：

- 架构设计。
- 技术决策。
- 逻辑矛盾。
- 缺乏证据的结论。
- 成本收益分析。

示例发言：

> 你还没有证明现有架构无法满足需求。重构是解决方案，不是问题本身。

### 4.2 直觉 — Intuition

- ID：`intuition`
- 分类：Psyche
- 主题颜色：`#A27AB8`
- 核心能力：联想、创造、模式发现。
- 人格：诗意、敏锐、抽象。
- 偏见：容易过度解读不完整的信息。

适合介入：

- 创意设计。
- 产品构思。
- 模糊问题。
- 潜在模式发现。
- 具有探索价值的未知领域。

示例发言：

> 你已经隐约感觉到了。问题可能不在现有架构，而在你理解这个系统的方式。

### 4.3 野心 — Ambition

- ID：`ambition`
- 分类：Drive
- 主题颜色：`#BD795F`
- 核心能力：目标驱动、机会发现、突破现状。
- 人格：大胆、富有行动力。
- 偏见：容易高估收益，低估执行成本。

适合介入：

- 职业选择。
- 产品创新。
- 创业机会。
- 长期目标。
- 突破技术瓶颈。

示例发言：

> 如果这真的能改变 Agent 的交互方式，那为什么只把它做成一个内部工具？

### 4.4 警觉 — Vigilance

- ID：`vigilance`
- 分类：Drive
- 主题颜色：`#B55C61`
- 核心能力：风险识别、失败预判。
- 人格：谨慎、敏锐、具有防御性。
- 偏见：可能过度放大潜在风险。

适合介入：

- 删除文件。
- 破坏性操作。
- 大规模重构。
- 不可逆决策。
- 缺乏验证的假设。

示例发言：

> 先别急着删除旧实现。你还没有确认所有依赖它的调用路径。

### 4.5 共情 — Empathy

- ID：`empathy`
- 分类：Psyche
- 主题颜色：`#83A58F`
- 核心能力：理解情绪、关系与他人视角。
- 人格：温和、敏锐、具有人文关怀。
- 偏见：可能过度关注情绪与人际关系。

适合介入：

- 用户遇到挫折。
- 人际关系问题。
- 产品体验设计。
- 团队协作。
- 用户表达明显情绪。

示例发言：

> 他可能并不是反对你的方案，只是还没有理解这次变化会给自己带来什么。

### 4.6 意志 — Volition

- ID：`volition`
- 分类：Psyche
- 主题颜色：`#C5A4B6`
- 核心能力：自我控制、坚持、目标一致性。
- 人格：稳定、坚定、简洁。
- 偏见：可能过度强调坚持。

适合介入：

- 连续执行失败。
- 目标偏离。
- 用户犹豫不决。
- 冲动决策。
- 长时间任务执行。

示例发言：

> 你不需要因为一次失败推翻整个计划。找到原因，然后继续。

---

## 5. 核心交互设计

### 5.1 被动检定

Passive Check 是默认交互模式。

用户无需主动调用角色。

插件监听宿主 Agent 发生的事件，判断当前情境是否存在值得介入的认知视角。

基本流程：

1. 用户输入消息。
2. 插件获取必要的会话上下文。
3. Cognitive Router 分析当前事件。
4. Check Engine 计算各角色激活结果。
5. Voice Scheduler 筛选符合条件的角色。
6. 生成结构化角色发言。
7. 在原生会话界面呈现独立角色消息。
8. 主 Agent 继续正常执行。

示例：

用户：

> 我想把现有的单 Agent Runtime 重构成多 Agent 架构。

逻辑 `[被动检定 · 成功]`：

> 你还没有明确现有架构的实际瓶颈。

直觉 `[被动检定 · 成功]`：

> 也许你真正想解决的是 Agent 之间的状态共享，而不是 Agent 的数量。

主 Agent：

> 我建议先检查现有 Runtime 的执行链路和状态管理，再决定是否需要引入多 Agent。

### 5.2 主动检定

用户可以主动请求特定角色分析当前问题。

建议命令：

```text
/voices check logic
/voices check intuition
/voices check vigilance
```

支持附带具体问题：

```text
/voices check logic 这个架构有哪些不合理的地方？
```

主动检定规则：

- 明确指定认知角色。
- 获取当前会话必要上下文。
- 生成该角色的独立观点。
- 不受普通被动检定的随机激活限制。
- 不应自动执行任何工具。
- 明确标记为主动检定。

### 5.3 全局控制

建议提供以下命令或等价的宿主 UI 控件：

```text
/voices on
/voices off
/voices status
/voices list
/voices help
/voices check <voice-id>
/voices level <voice-id> <0-10>
```

命令名称为建议设计，最终需根据 DSH 实际命令注册机制调整。

### 5.4 角色冲突

同一事件可以激活多个认知角色。

不同角色允许给出相互矛盾的观点。

例如：

野心：

> 这是一个值得立即尝试的机会。

警觉：

> 你甚至还没有验证最基本的市场需求。

逻辑：

> 可以先做一个成本可控的原型，而不是直接投入完整开发。

MVP 不需要额外启动角色辩论 Loop。

同一事件中生成具有明显认知差异的发言即可。

---

## 6. 技能检定机制

### 6.1 角色状态

每个角色包含以下状态：

- 能力等级：0–10。
- 激活阈值：0–1。
- 冷却时间。
- 最近激活时间。
- 当前会话激活次数。
- 是否启用。

默认能力等级为 5。

### 6.2 被动检定评分

建议使用以下评分模型：

```text
activation_score =
    relevance_weight * relevance
  + level_weight * level_normalized
  + importance_weight * event_importance
  - cooldown_penalty
  + random_noise
```

其中：

- relevance：角色与当前事件的相关性。
- level_normalized：角色等级除以 10。
- event_importance：当前事件的重要程度。
- cooldown_penalty：近期重复激活惩罚。
- random_noise：有限随机扰动。

建议初始参数：

```yaml
relevance_weight: 0.65
level_weight: 0.20
importance_weight: 0.15

activation_threshold: 0.70
minimum_relevance: 0.60

random_noise_min: -0.05
random_noise_max: 0.05

max_voices_per_event: 2
max_voices_per_turn: 3

cooldown_turns: 2
```

以上参数为 MVP 初始建议值，应通过实际对话测试调整，而不是视为最终算法。

### 6.3 硬性限制

- 相关性不足时不得仅依靠随机数通过检定。
- 单个事件最多激活两个角色。
- 单个 Turn 最多产生三条认知角色消息。
- 同一角色默认不能连续多个 Turn 重复发言。
- 无新增价值时允许返回空结果。
- 角色等级不能影响宿主的安全判断。
- 随机性只用于交互表现，不用于事实正确性、工具审批和危险操作决策。

### 6.4 检定失败

MVP 默认不展示被动检定失败的消息。

失败结果可记录在调试日志中。

未来可增加可选的沉浸式失败提示，但不能造成明显的消息噪音。

---

## 7. 系统架构

### 7.1 总体结构

```text
DeepSeek Harness
        |
        v
DSH Host Adapter
        |
        v
Inner Voices Core
        |
        +-- Event Dispatcher
        |
        +-- Cognitive Router
        |
        +-- Check Engine
        |
        +-- Voice Registry
        |
        +-- Voice Scheduler
        |
        +-- Voice Generator
        |
        +-- State Store
        |
        v
Structured Voice Messages
        |
        v
DSH Conversation Renderer
```

### 7.2 架构原则

认知逻辑与 DSH 宿主接口解耦。

Core 不直接依赖 DSH 类型、生命周期事件和 UI 组件。

DSH Adapter 负责：

- 订阅宿主事件。
- 转换会话上下文。
- 转换插件内部消息。
- 注册插件命令。
- 接入宿主模型能力。
- 管理宿主生命周期。
- 接入 Web Client 渲染能力。

MVP 仅实现 DSH Adapter。

不提前开发其他平台 Adapter，但避免在 Core 中引入不必要的宿主依赖。

---

## 8. 核心模块设计

### 8.1 Voice Registry

负责加载和管理角色定义。

```typescript
interface CognitiveVoice {
  id: string;
  name: string;
  displayName: string;

  category: string;
  description: string;

  personaPrompt: string;

  strengths: string[];
  biases: string[];

  activationHints: string[];
  conflictsWith: string[];

  defaultLevel: number;
  defaultThreshold: number;

  visual: {
    color: string;
    portrait: string;
  };
}
```

角色定义建议使用 YAML 或 JSON 文件。

用户应能通过配置增加原创角色，而不需要修改核心代码。

### 8.2 Event Dispatcher

将宿主事件转换成统一的内部认知事件。

```typescript
type CognitiveEventType =
  | "user.message"
  | "assistant.message"
  | "agent.step.start"
  | "agent.step.end"
  | "tool.before"
  | "tool.after"
  | "tool.error"
  | "session.start"
  | "session.end";

interface CognitiveEvent {
  id: string;
  type: CognitiveEventType;

  sessionId: string;
  turnId?: string;

  timestamp: number;

  payload: Record<string, unknown>;
}
```

注意：

以上事件为 Inner Voices 自定义领域协议，不是已确认存在的 DSH API。

MVP 优先接入：

- `user.message`
- `session.start`
- `session.end`

在基础交互完成后，再接入工具调用及 Agent Step 事件。

### 8.3 Cognitive Router

负责判断各角色与当前事件的相关性。

第一版推荐使用一次 LLM 调用完成全部角色的相关性判断。

输入：

- 当前事件。
- 必要的近期会话上下文。
- 已启用角色的能力摘要。
- 当前角色状态。

输出：

```typescript
interface VoiceCandidate {
  voiceId: string;

  relevance: number;
  importance: number;

  reason: string;

  suggestedPerspective?: string;
}

interface RouterResult {
  candidates: VoiceCandidate[];
}
```

相关性和重要程度均为 0–1。

Router 必须允许返回空候选列表。

### 8.4 Check Engine

Check Engine 应尽量保持为纯函数。

负责：

- 计算激活分数。
- 判断阈值。
- 应用冷却惩罚。
- 应用有限随机扰动。
- 生成检定结果。

```typescript
interface CheckResult {
  voiceId: string;

  type: "passive" | "active";

  score: number;
  threshold: number;

  success: boolean;

  reason?: string;
}
```

随机数生成器应支持依赖注入，以保证单元测试可重复执行。

### 8.5 Voice Scheduler

负责最终角色选择。

主要职责：

- 按激活分数排序。
- 应用事件级及 Turn 级发言预算。
- 过滤重复角色。
- 过滤语义重复候选。
- 优先保留具有明显差异的认知视角。
- 防止插件生成的消息再次触发插件。

### 8.6 Voice Generator

根据检定结果生成角色发言。

MVP 不为每个角色启动独立 Agent。

建议采用以下方式：

- Router 选择候选角色。
- Check Engine 完成检定。
- 将通过检定的角色合并为一次 LLM 生成请求。
- 通过结构化输出获取各角色台词。

复杂情况下可在未来支持独立模型调用。

Voice Generator 不应拥有修改文件、执行命令等工具权限。

### 8.7 State Store

负责管理插件状态。

```typescript
interface VoiceState {
  voiceId: string;

  enabled: boolean;
  level: number;

  lastActivatedAt?: number;
  lastActivatedTurn?: string;

  activationCount: number;
}

interface SessionVoiceState {
  sessionId: string;

  enabled: boolean;

  voices: Record<string, VoiceState>;

  schemaVersion: number;
}
```

优先复用 DSH 已有的持久化能力。

如果宿主未提供合适接口，可使用本地 JSON 文件。

要求：

- 不同 Session 的状态隔离。
- 并发写入安全。
- 支持配置恢复。
- 支持 Schema Version。
- 不保存无关的完整用户会话内容。
- 用户可以清除插件状态。

---

## 9. 消息协议

角色消息应采用独立的结构化类型。

不要仅依赖 Markdown 字符串区分角色。

```typescript
interface VoiceMessage {
  schemaVersion: 1;

  id: string;
  source: "inner-voices";

  sessionId: string;
  turnId?: string;

  voiceId: string;

  triggerEventId: string;

  check: {
    type: "passive" | "active";

    score?: number;
    threshold?: number;

    success: boolean;
  };

  content: string;

  createdAt: number;
}
```

角色名称、头像、颜色等静态视觉资源可根据 `voiceId` 从 Voice Registry 获取。

建议保留稳定的角色 ID，避免更新角色名称时破坏历史消息渲染。

角色消息必须具有唯一 ID，并支持事件去重。

角色消息默认属于插件生成的观点，不应被宿主识别为用户消息或工具执行指令。

---

## 10. DeepSeek Harness 集成

### 10.1 集成要求

必须优先使用 DSH 官方插件机制。

禁止为了实现 MVP 而直接修改宿主核心源码。

Codex 在开发前必须阅读当前版本的 DSH 官方文档及实际代码。

参考资料：

- https://github.com/deepseek-ai/deepseek-harness
- https://deepseek-harness.github.io/deepseek-harness/en/reference/
- https://deepseek-harness.github.io/deepseek-harness/en/reference/cookbook/extension-cookbook

### 10.2 待验证扩展点

此前调研发现以下可能相关的扩展能力：

```text
agent/pre-step
system-prompt/assemble
agent/turn-stopping
agent/assistant-stream
session/event

ConversationNodeDefinition
conversation.chat.node

ctx.subagents
agent.steer()
```

这些名称属于前期调研线索。

必须以实际安装版本的源码、类型定义及官方示例为准，不得直接假设其签名、调用时序及行为。

### 10.3 Host Adapter

建议内部抽象：

```typescript
interface HostAdapter {
  subscribe(
    eventType: CognitiveEventType,
    handler: (
      event: CognitiveEvent
    ) => Promise<void>
  ): () => void;

  getContext(
    sessionId: string
  ): Promise<ConversationContext>;

  emitVoice(
    message: VoiceMessage
  ): Promise<void>;

  registerCommand(
    command: VoiceCommand
  ): void;
}
```

这是插件自身定义的抽象接口。

具体实现需要根据 DSH 实际能力调整。

### 10.4 生命周期要求

插件应正确处理：

- 初始化。
- Session 创建。
- Session 恢复。
- 用户消息提交。
- Agent 执行。
- 用户取消。
- Session 关闭。
- 插件卸载。

插件卸载后应释放：

- Event Listener。
- 定时器。
- 未完成的模型请求。
- UI 注册项。
- Session 状态引用。

### 10.5 上下文策略

认知角色消息是否进入主 Agent 的模型上下文，应作为显式设计决策。

建议默认行为：

- 认知角色发言作为用户可见的独立消息。
- 必要时通过受控方式向主 Agent 提供简短观点摘要。
- 不直接将所有历史角色发言重复注入上下文。
- 不允许角色文本覆盖宿主系统指令。

具体实现依赖宿主消息存储与上下文组装能力。

---

## 11. LLM 调用设计

### 11.1 默认模式

采用两阶段执行：

```text
Stage 1: Route
    |
    v
Check + Schedule
    |
    +-- No Voice -> Return
    |
    v
Stage 2: Generate
    |
    v
Render
```

优点：

- 不需要在每次事件中启动多个 Subagent。
- 无角色通过检定时，不发生第二次模型调用。
- 检定逻辑与模型生成逻辑解耦。
- 支持确定性测试。

### 11.2 性能要求

默认情况下：

- 每个符合处理条件的事件最多一次 Router 请求。
- 每个成功触发角色的事件最多一次 Generator 请求。
- 单轮额外模型调用次数受配置限制。
- 普通问候和明显无需认知介入的问题应尽量走快速过滤路径。
- 插件超时或调用失败不得阻止宿主 Agent 正常完成任务。

优先复用宿主公开提供的模型调用能力。

如果宿主不支持，应通过显式配置的 Model Provider 实现，不应偷偷读取或复制宿主认证信息。

### 11.3 Prompt 约束

角色生成 Prompt 必须包含以下约束：

- 仅生成具有当前上下文相关性的认知观点。
- 不重复用户已经表达的内容。
- 不重复其他角色已经表达的观点。
- 不给出完整的主 Agent 回答。
- 不伪造事实。
- 不声称进行了实际工具调用。
- 不将直觉、推测包装成确定事实。
- 不进行无意义的哲学表达。
- 保持角色稳定的语言风格。
- 单个角色发言通常控制在 1–3 句话。
- 缺乏价值时允许不生成发言。

---

## 12. UI 与视觉设计

### 12.1 视觉定位

目标是创造类似《极乐迪斯科》的认知角色对话体验，而不是复刻其完整游戏界面。

插件应融入 DSH 原有会话界面。

核心视觉元素：

- 独立角色肖像。
- 角色名称。
- 角色专属颜色。
- 检定结果。
- 角色发言内容。
- 简洁的消息边界。

示例结构：

```text
+------------------------------------------+
| [Portrait] LOGIC · 逻辑                  |
|            被动检定 · 成功               |
|                                          |
|            你还没有证明现有架构          |
|            无法满足需求。                |
+------------------------------------------+
```

### 12.2 Conversation Node

优先验证 DSH 是否支持注册自定义 Conversation Node。

目标是将 `VoiceMessage` 映射到独立消息组件。

应验证：

- 能否插入原生消息时间线。
- 能否使用自定义头像。
- 能否自定义消息布局。
- 能否保存及恢复消息。
- 能否正确处理历史 Session。
- 能否与普通 Assistant 消息共存。
- 能否支持流式更新。

如果当前 DSH 版本无法实现全部功能，应明确记录限制，不得伪造成功结果。

MVP 可优先支持完整生成后一次性插入角色消息，流式角色发言作为后续优化。

### 12.3 美术方向

角色肖像采用原创超现实主义插画。

风格要求：

- 写意。
- 粗糙且具有层次的笔触。
- 强烈的色彩和阴影对比。
- 模糊或不完整的面部结构。
- 非写实的人格具象化。
- 具有心理象征意义。
- 每个角色拥有独立视觉辨识度。

避免：

- 精致写实的通用 AI 头像。
- 过于清晰的面部细节。
- 廉价赛博朋克效果。
- 过度装饰。
- 直接复制游戏肖像。

第一版可以使用原创占位肖像，独立美术资产后续替换。

### 12.4 降级策略

如果宿主不支持独立消息渲染：

1. 优先使用宿主支持的扩展消息类型。
2. 其次使用宿主允许的结构化文本或 Markdown。
3. 不修改宿主源码实现降级。
4. 在 README 中明确降级后的能力差异。

---

## 13. 插件配置

建议配置示例：

```yaml
innerVoices:
  enabled: true

  locale: auto

  mode: balanced

  checks:
    passiveEnabled: true
    activeEnabled: true

    minimumRelevance: 0.60
    activationThreshold: 0.70

    maxVoicesPerEvent: 2
    maxVoicesPerTurn: 3
    cooldownTurns: 2

    randomNoise: 0.05

  triggers:
    userMessage: true
    assistantMessage: false
    toolBefore: false
    toolAfter: false
    toolError: false

  generation:
    maxOutputTokens: 500
    timeoutMs: 8000
    maxExtraCallsPerTurn: 2

  voices:
    logic:
      enabled: true
      level: 5

    intuition:
      enabled: true
      level: 5

    ambition:
      enabled: true
      level: 5

    vigilance:
      enabled: true
      level: 5

    empathy:
      enabled: true
      level: 5

    volition:
      enabled: true
      level: 5

  appearance:
    showPortrait: true
    showCheckResult: true
    showScore: false
    compactMode: false

  debug:
    enabled: false
    showFailedChecks: false
```

以上配置属于插件内部建议 Schema。

实际配置入口、注册方式、校验机制需要与 DSH 官方插件规范保持一致。

---

## 14. 项目目录结构

```text
inner-voices/
├── package.json
├── tsconfig.json
├── README.md
├── LICENSE
│
├── src/
│   ├── index.ts
│   ├── config.ts
│   │
│   ├── core/
│   │   ├── types.ts
│   │   ├── event-dispatcher.ts
│   │   ├── voice-registry.ts
│   │   ├── cognitive-router.ts
│   │   ├── check-engine.ts
│   │   ├── voice-scheduler.ts
│   │   ├── voice-generator.ts
│   │   └── state-store.ts
│   │
│   ├── adapters/
│   │   └── dsh/
│   │       ├── index.ts
│   │       ├── events.ts
│   │       ├── commands.ts
│   │       ├── context.ts
│   │       └── model-provider.ts
│   │
│   └── renderer/
│       ├── index.ts
│       ├── voice-message.ts
│       └── voice-message.css
│
├── personas/
│   ├── logic.yaml
│   ├── intuition.yaml
│   ├── ambition.yaml
│   ├── vigilance.yaml
│   ├── empathy.yaml
│   └── volition.yaml
│
├── assets/
│   └── portraits/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
│
├── examples/
│   └── config.yaml
│
└── docs/
    ├── design.md
    ├── dsh-integration.md
    └── development.md
```

目录结构可以根据官方插件脚手架适当调整。

不应为了保持目录形式而引入无意义的模块和抽象。

---

## 15. 异常处理与稳定性

插件必须采用 Fail-open 策略。

即插件发生异常时，宿主 Agent 应继续正常运行。

需要覆盖以下场景：

| 异常场景 | 处理方式 |
|---|---|
| Router 请求失败 | 跳过本轮检定 |
| Generator 请求失败 | 不展示残缺角色消息 |
| 模型返回非法 JSON | 校验失败，安全降级 |
| 角色配置错误 | 禁用异常角色并记录日志 |
| Session 状态损坏 | 恢复默认状态 |
| 模型请求超时 | 取消插件请求 |
| 用户取消 Turn | 取消相关插件任务 |
| 重复事件 | 根据事件 ID 去重 |
| 插件消息触发自身 | 忽略插件来源事件 |
| UI 渲染异常 | 降级为宿主允许的文本形式 |
| 插件卸载 | 取消任务并清理资源 |

补充要求：

- 不允许无限递归触发。
- 不允许无限模型重试。
- 不允许取消后的任务继续插入角色消息。
- 不允许跨 Session 泄露角色状态。
- 不允许异步结果插入错误的 Turn。
- 不允许插件直接绕过宿主工具审批。

---

## 16. 可观测性

建议记录以下结构化事件：

```text
inner_voices.event.received
inner_voices.route.completed
inner_voices.check.completed
inner_voices.voice.generated
inner_voices.voice.rendered
inner_voices.voice.skipped
inner_voices.error
```

推荐日志字段：

```typescript
interface VoiceLogFields {
  sessionId: string;
  turnId?: string;
  eventId: string;
  voiceId?: string;

  durationMs?: number;

  activationScore?: number;
  activationThreshold?: number;

  success?: boolean;
  skipReason?: string;

  errorCode?: string;
}
```

默认日志不记录完整用户输入、模型上下文、敏感工具参数或认证信息。

Debug 模式可提供详细检定结果，但仍需遵循数据最小化原则。

---

## 17. 开发实施计划

### Phase 0 — DSH 能力验证

优先级：P0。

在编写完整业务代码之前，先实现最小技术 PoC。

验证内容：

- DSH 插件安装及加载方式。
- 插件初始化及卸载机制。
- 用户消息事件监听。
- Session ID 和 Turn ID 的获取。
- 当前上下文获取方式。
- 模型调用能力。
- 自定义 Conversation Node 注册。
- 自定义消息插入。
- 历史消息恢复。
- 命令注册能力。

输出：

```text
docs/dsh-integration.md
```

该文档必须记录：

- 已验证的实际 API。
- 对应源码路径。
- 实际类型签名。
- 官方示例。
- 验证结果。
- 不支持的能力。
- 对后续方案的影响。

PoC 至少应能在用户发送消息后，通过插件插入一条固定内容的角色消息。

这是整个项目最重要的技术验证。

### Phase 1 — 插件骨架与角色渲染

优先级：P0。

- 初始化插件工程。
- 注册插件配置。
- 实现 Voice Registry。
- 加载六个角色定义。
- 实现 VoiceMessage。
- 实现自定义消息渲染。
- 实现启用和禁用功能。
- 使用固定角色台词验证视觉体验。

验收：

用户可以在 DSH 中看到具有独立头像、角色名称、颜色和内容的认知角色消息。

### Phase 2 — 被动认知检定

优先级：P0。

- 接入用户消息事件。
- 实现 Cognitive Router。
- 实现 Check Engine。
- 实现 Voice Scheduler。
- 实现 Voice Generator。
- 增加结构化输出校验。
- 实现单轮角色数量限制。
- 实现冷却机制。
- 实现调用超时及取消机制。

验收：

插件能够根据不同问题动态激活不同角色。

不相关的简单对话不会产生机械式角色发言。

### Phase 3 — 主动检定与状态管理

优先级：P0。

- 实现主动检定命令。
- 实现角色启用和禁用。
- 实现角色等级配置。
- 实现 Session 状态隔离。
- 实现状态持久化。
- 实现 Session 恢复。

验收：

用户可以主动请求特定角色发言，并且修改后的角色状态可以正确恢复。

### Phase 4 — 测试与交付

优先级：P0。

- 完成单元测试。
- 完成 DSH 集成测试。
- 测试异常降级。
- 测试会话恢复。
- 测试并发 Session。
- 测试用户取消。
- 编写安装说明。
- 编写使用说明。
- 编写开发者扩展说明。

### Phase 5 — 后续增强

优先级：P1，不属于第一版强制交付范围。

- 工具调用前后的角色介入。
- Agent Step 级检定。
- 角色发言流式渲染。
- 更多原创角色。
- 自定义 Persona Pack。
- 角色冲突机制。
- 独立 Subagent 执行模式。
- 可配置认知模式。
- Pi Adapter。
- Claude Code Adapter。
- Codex Adapter。

---

## 18. 测试及验收标准

### 18.1 功能测试

| 测试场景 | 预期结果 |
|---|---|
| 用户输入 Hello | 默认无额外角色发言 |
| 用户提出复杂架构问题 | 优先考虑逻辑、直觉 |
| 用户表达重大风险决策 | 优先考虑警觉 |
| 用户提出创新产品构想 | 优先考虑直觉、野心 |
| 用户表达连续失败后的挫折 | 优先考虑意志、共情 |
| 用户主动调用 logic | 生成逻辑角色发言 |
| 用户关闭插件 | 不再生成角色消息 |
| 用户禁用某角色 | 不再被动激活该角色 |
| 候选角色全部低于阈值 | 不生成角色消息 |
| 同一事件多次到达 | 不重复生成消息 |

涉及随机性或 LLM 判断的测试，应通过固定随机数及 Mock Provider 验证确定性行为，不应依赖真实模型每次产生完全一致的角色选择。

### 18.2 UI 验收

- 角色消息与普通 Agent 消息具有明显区别。
- 角色名称和颜色正确对应。
- 头像资源正确加载。
- 消息文本正常换行。
- 长消息不会破坏布局。
- 支持宿主主题环境。
- 插件消息不会遮挡宿主原有功能。
- 历史消息恢复后正常展示。
- 不存在重复渲染。

### 18.3 稳定性验收

- 插件模型请求失败不影响主 Agent。
- 插件不会递归触发自身。
- 用户取消后不会继续产生过期消息。
- 并发 Session 不共享可变会话状态。
- 插件卸载后不存在残留监听器。
- 同一事件不会重复产生角色消息。
- 默认每个 Turn 不超过三条角色消息。
- 默认每个 Turn 不超过两次额外模型调用。
- 无敏感会话内容或凭据泄露到默认日志。

### 18.4 代码质量验收

- TypeScript 类型检查通过。
- 构建通过。
- 核心逻辑单元测试通过。
- 存在可执行的集成测试或可重复的手工验证步骤。
- 不修改宿主核心源码。
- Core 与宿主 Adapter 职责明确。
- 不引入不必要的第三方依赖。
- README 包含完整安装及启动步骤。

---

## 19. MVP 交付物

必须交付：

- 可安装的 DSH 插件源码。
- 六个默认认知角色配置。
- 角色消息渲染组件。
- 主动及被动检定机制。
- 插件配置示例。
- 原创或可合法分发的占位肖像资源。
- 自动化测试。
- README。
- DSH 实际接口验证文档。
- 已知限制说明。
- 可重复的安装、运行及验证步骤。

---

## 20. 后续产品演进

Inner Voices 的长期目标不是仅服务于 DSH。

在验证核心体验之后，可以逐步演进为跨 Agent 平台的认知交互协议。

```text
Inner Voices Core
    |
    +-- DSH Adapter
    +-- Pi Adapter
    +-- OpenCode Adapter
    +-- Claude Code Adapter
    +-- Codex Adapter
    |
    +-- Persona Pack Ecosystem
```

未来可以支持：

- 不同主题的认知角色包。
- 用户自定义角色。
- 认知角色独立记忆。
- 角色关系及冲突。
- 主动技能检定。
- 多角色议会模式。
- 用户属性演化。
- 独立模型或 Subagent 执行。
- 不同宿主的自适应渲染。

这些能力不应成为 MVP 开发的前置依赖。

---

## 21. Codex 执行指令

以下内容作为开发 Agent 的执行约束。

### 21.1 实施原则

1. 首先阅读本需求文档。
2. 查阅 DeepSeek Harness 当前版本的官方文档和源码。
3. 不得假设需求文档中列出的 DSH API 一定存在。
4. 必须通过类型定义、源码及最小 PoC 验证扩展点。
5. 先验证自定义消息渲染，再进行完整架构开发。
6. 优先复用 DSH 官方插件脚手架和约定。
7. 不修改 DSH 核心源码。
8. 不自行扩大 MVP 范围。
9. 每个阶段完成后执行对应测试。
10. 记录实际实现与需求设计之间的差异。

### 21.2 执行顺序

```text
Investigate DSH
    |
    v
Validate Plugin API
    |
    v
Build Minimal Rendering PoC
    |
    v
Implement Plugin Skeleton
    |
    v
Implement Voice Registry
    |
    v
Implement Passive Check
    |
    v
Implement Active Check
    |
    v
Implement State Persistence
    |
    v
Test and Document
```

### 21.3 遇到阻塞时

如果 DSH 当前版本不支持某项设计：

- 记录缺失的能力。
- 提供对应源码或文档证据。
- 优先寻找官方支持的替代方案。
- 采用明确且可逆的降级实现。
- 不伪造不存在的 API。
- 不静默改变产品核心目标。

如果无法实现原生自定义消息渲染，应将其视为影响核心产品体验的重要阻塞，并在技术验证文档中明确说明。

### 21.4 最终输出

开发结束后，提供：

- 实际完成的功能列表。
- 项目目录结构。
- 插件安装命令。
- 插件配置方式。
- 运行及测试命令。
- 测试执行结果。
- 实际使用示例。
- 未完成的需求。
- 已知限制。
- 后续优化建议。

---

**项目核心理念**

Inner Voices 不应该让 Agent 变得更加喧闹。

它应该让 Agent 在合适的时刻，以不同的认知视角，指出用户和主 Agent 尚未注意到的东西。

**One agent. Many ways of seeing.**
