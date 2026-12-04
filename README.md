# Inner Voices · 内在之声

Inner Voices 在 DeepSeek Harness 的原生 Chat 时间线中插入认知角色卡片。问候通常保持安静。可触发游戏中文稿中四个属性下的 24 项技能，也可以让眼前的物件借某项技能开口。主 Agent 继续使用原有模型、工具和审批流程。

## 安装与启动

需要 Node.js **24.9 或更新版本**、PATH 中可执行的 **pnpm**（安装插件时使用），以及 **DSH 0.2.2-rc.5**。普通使用沿用 DSH 中已配置、可正常对话的模型。先在仓库根目录打包并安装到 Web profile，再启动 Web。

```sh
npm ci
npm run build
npm pack
npx --yes @deepseek-ai/dsh@0.2.2-rc.5 plugin --profile web add "$PWD/dsh-plugin-inner-voices-0.2.8.tgz"
npx --yes @deepseek-ai/dsh@0.2.2-rc.5 web
```

已有对应版本的 `dsh` 时，可以用 `dsh` 替换上面的 `npx --yes @deepseek-ai/dsh@0.2.2-rc.5`。拿到构建好的 tgz 后可直接执行安装和启动两步。已打开的 Web 宿主请在安装后重新启动。首次使用 DSH 时，在宿主内完成模型和工作区设置。

在 Chat 输入 `/voices check logic 重构前要先验证哪个假设？`。有新的观点时，原生时间线会出现带肖像、角色名和检定类型的卡片。普通消息也会触发被动分析，例如「我们准备淘汰原来的状态存储，怎样判断现在迁移是值得的？」。模型可以返回空结果。

在当前对话中，如果有角色发言，先显示这一轮的所有角色卡，再显示主回复。问候会直接进入主回复。需要模型选角但结果为沉默时，主回复会在选角结束后开始。打开旧对话可以直接阅读原有主回复。

## 卡片外的主回复

默认情况下，技能卡挑出一句话里容易漏掉的线索；主助手则从眼前的事接话，给出判断、行动或用户要求的成品。比如三个人把清单截了图，卡片可以追问谁点错了按钮；主助手可以让你找其中一人，看那张图后来用在了哪里。原文对读和其他样例见[主回复的写法](docs/main-reply-style.zh.md)。

在插件配置中设置 `mainReplyStyle: false`，即可单独关掉主回复风格并保留卡片。`/voices off` 会在当前会话同时关闭两者。如果宿主 persona 显式以 `complete: true` 接管整段系统提示，主回复遵循该 persona。需要叠加时可保留原 persona 的内容，改用可组合模式。

## 会话内控制

| 输入 | 效果 |
| --- | --- |
| `/voices help`、`/voices list`、`/voices status` | 查看用法、可用角色及当前设置 |
| `/voices on`、`/voices off` | 切换当前会话的认知检定 |
| `/voices check vigilance [问题]` | 指定角色主动检定。省略问题时使用最近的对话 |
| `/voices disable ambition`、`/voices enable ambition` | 单独禁用或启用角色 |
| `/voices level logic 8` | 修改当前会话中该角色的等级，取值 0–10 |
| `/voices reset` | 清除本会话的插件观点、计数和设置，恢复 profile 默认值 |

`off` 保留历史观点。`reset` 清除插件历史。DSH 记录过的用户输入和命令仍由宿主管理。卸载可执行 `dsh plugin --profile web remove dsh-plugin-inner-voices` 后重启宿主。

## 固定技能和情境角色

24 项技能均可在 `/voices list` 中找到，可以用中文显示名、稳定 ID 或英文名（空格换成连字符）点名，例如 `/voices check 能工巧匠 右脚踩到底的时候车子才响。`。旧 ID、旧中文名和已有会话设置继续生效。完整对照见[角色表](docs/voice-catalog.zh.md)。

被动检定中，如果用户已经把一个具体东西写成对手，比如觉得离职半年的旧工牌还在给自己记迟到，模型可以让它借「内陆帝国」的身份说话。卡片显示临时名和所属技能，原文必须找得到触发它的片段。每个事件最多一位临时角色，沿用所属技能的开关、冷却和消息额度。主动点名始终由技能本人开口。在配置里设 `checks.dynamicVoices: false` 可关闭临时角色。

## 配置和扩展角色

加载随仓库提供的 profile 配置示例即可调整模型调用预算、阈值、冷却、语言和卡片外观。会话命令的设置优先于 profile 中的默认值。[配置示例](examples/config.yaml)

```sh
npx --yes @deepseek-ai/dsh@0.2.2-rc.5 web --patch "$PWD/examples/config.yaml"
```

在 `config.personas` 数组中加入角色定义，为它指定唯一的小写 ID、名称、认知特长、偏见、触发线索、人格提示和主题色。无效、重名的配置角色会被单独跳过。[Logic 的完整定义](personas/logic.json)

24 项固定技能使用《极乐迪斯科》技能面板原图，冰箱使用冰熊冰箱插图。自定义角色的 `visual.portrait` 可以填写技能 ID，也可以选用九幅物件画，例如用 `object-key` 指定钥匙。省略此字段或填入未收录的 ID 时，插件会按角色名称和定义在本地选图。客串角色优先使用与眼前物件匹配的画，例如旧工牌会显示工牌图。可用 ID 与回退规则见[角色与头像目录](docs/voice-catalog.zh.md#头像库)。

阈值优先级依次为角色配置的 `voices.<id>.threshold`、显式的 `checks.activationThreshold`、角色定义的 `defaultThreshold`。默认相关性下限为 0.60，内置技能的默认激活阈值均为 0.70，冷却期为两个后续 Turn。每个事件至多两个角色，同一 Turn 至多三条观点、两次附加模型请求。主动检定跳过路由评分，仍遵守开关及预算。空闲时单独提交的主动命令有自己的预算。一次检定的选角和生成合计默认最多等待 45 秒。每次辅助请求的输出上限为 1600 token，部分模型会把内部推理也计入这项上限。可以用 `generation.timeoutMs` 和 `generation.maxOutputTokens` 调整。

## 测试

```sh
npm ci
npm run build
npm test
```

浏览器端到端测试自动打包，将 tgz 安装到临时 DSH profile，在原生 Web 输入框中发消息，然后关闭宿主并清理测试数据。这里用本地确定性模型服务，测试无需真实模型密钥。需要可执行的发布版 DSH 和 Chromium。

```sh
npm install --prefix "$PWD/node_modules/.e2e-host" @deepseek-ai/dsh@0.2.2-rc.5
npx playwright install chromium
DSH_BIN="$PWD/node_modules/.e2e-host/node_modules/.bin/dsh" npm run test:e2e
```

也可使用 PATH 中的 `dsh`。已安装 Google Chrome 时设置 `CHROME_CHANNEL=chrome` 即可使用它。确定性回归截图写入 `test-results/inner-voices-fixture.png`。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `src/core/` | 配置、角色注册、路由、评分、调度、生成、状态协议 |
| `src/adapters/dsh/` | 宿主生命周期、命令、模型流、持久化与经鉴权的历史读取 |
| `src/renderer/`、`src/message.ts` | Conversation Node、卡片、结构化消息和运行时校验 |
| `personas/`、`assets/portraits/` | 24 项技能的定义和专属肖像，以及九幅供客串和自定义角色使用的物件画 |
| `tests/`、`tests/e2e/` | 核心与宿主接口测试、可重复的真实浏览器验收 |
| `cordis.patch.yml`、`scripts/build.mjs` | 独立安装清单、宿主与 Web 两个产物的构建 |

## 兼容性与验证范围

角色卡片支持 Web Chat、同一会话刷新和宿主重启。每个触发事件对应一个原生节点，同一事件的角色分别呈现为独立卡片。外部插件采用宿主存储域保存观点，宿主原生会话导出和分叉不会自动携带这些卡片。读取接口沿用 DSH 的 owner 权限，共享会话的非 owner 访客看不到观点。当前版本按完整台词一次性显示，工具和步骤级触发留待后续阶段。[接口、证据与设计差异](docs/dsh-integration.md)

固定输入的行为和文案可参照[验收样稿](docs/voice-copy-acceptance.zh.md)及[逐条实测](docs/voice-copy-live.zh.md)。

评审游戏角色的中文声线时，使用[游戏原文评测集](docs/disco-source-eval.zh.md)。59 条输入与参考答句逐条对应 PDF 页码，输入文件可单独交给模型。

Inner Voices 是独立社区插件，角色分类与内心对话的灵感来自 ZA/UM 的《极乐迪斯科》。24 幅技能肖像与冰箱插图分别裁自中文文本汇编第 2 页和第 628 页，游戏美术权利由原权利人保留。项目的 MIT 许可适用于插件代码及其余八幅自制物件画。[游戏官网](https://discoelysium.com/) · [头像来源与制作记录](assets/portraits/art-direction.md) · [项目许可](LICENSE)
