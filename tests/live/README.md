# 在 DSH Web 中复跑 12 条真实模型用例

从仓库根目录执行。每条用例都会新建临时 DSH profile、安装同一个插件包、在 Chromium 打开的原生会话中提交问题，并核对持久化消息和可见卡片。主 Agent 和插件均使用真实模型，会产生所选服务的推理用量。本组覆盖纯文本对话、主动检定和被动检定，评测配置关闭宿主工具、自动标题和会话日志上传。

## 准备

使用 Node.js ≥24.9。在同一个终端执行以下命令。

```sh
npm ci
npx playwright install chromium
eval_dir=$(mktemp -d)
npm install --prefix "$eval_dir/host" @deepseek-ai/dsh@0.2.2-rc.5
export DSH_BIN="$eval_dir/host/node_modules/.bin/dsh"
tarball=$(npm pack --silent --pack-destination "$eval_dir" | tail -n 1)
out="test-results/live/$(date +%Y%m%d-%H%M%S)"
```

## 通过官方 API 运行

将已有的 `DEEPSEEK_API_KEY` 放在调用环境中。脚本默认直连 DeepSeek 官方 Messages 接口。

```sh
unset DSH_LIVE_BASE_URL
node tests/live/web.mjs tests/live/cases.json "$eval_dir/$tarball" "$out"
```

## 通过本机 DSH 的官方适配器运行

桥接程序在回环地址的随机路径接收纯文本请求，由官方适配器解析本机已配置的凭据并直连 DeepSeek。请使用与凭据文档格式匹配的 DSH 包。最初的 12 条卡片验收使用 `0.1.0-rc.6`、`deepseek-v4-flash` 和 Chat Completions；主回复对照使用 `0.2.2-rc.5`、`deepseek-flash` 和官方 Messages 接口。二者均关闭思考模式；安装插件、运行对话的 Web 宿主为 `0.2.2-rc.5`。以下 macOS 命令将已有 DSH 配置目录设为只读。

```sh
(
  set -e
  adapter_packages="$eval_dir/host/node_modules/@deepseek-ai"  # 0.2.2-rc.5
  # 旧格式凭据请选对应安装的包，如 "$HOME/.dsh/profiles/node_modules/@deepseek-ai"。
  trap 'kill "$bridge_pid" 2>/dev/null || true' EXIT
  /usr/bin/sandbox-exec \
    -p "(version 1)(allow default)(deny file-write* (subpath \"$HOME/.dsh\"))" \
    "$(command -v node)" tests/live/provider.mjs \
    "$adapter_packages" > "$eval_dir/endpoint" &
  bridge_pid=$!
  while [ ! -s "$eval_dir/endpoint" ]; do
    kill -0 "$bridge_pid" || exit 1
    sleep 0.2
  done
  DSH_LIVE_BASE_URL="$(cat "$eval_dir/endpoint")" \
    node tests/live/web.mjs tests/live/cases.json "$eval_dir/$tarball" "$out"
)
```

此脚本默认给路由和生成合计 45 秒，与 0.2.7 的默认值一致。复测最初的 12 条验收时可显式设为 8000 毫秒以还原当时条件。`DSH_LIVE_TIMEOUT_MS` 可在复查慢请求时显式覆盖此值。比较不同版本时，使用相同模型、时限和用例文件，并指定独立输出目录。

## 阅读结果

- `run.json` 记录宿主版本、插件包 SHA-256、检定时限和已完成的用例编号。
- `01.json` 至 `12.json` 中的 `query` 是输入，`hostOutcome` 是宿主完成状态，`outcome` 说明角色发言、沉默或请求失败的原因类别。`calls` 记录主 Agent、路由和生成请求的状态、首尾时间及模型标识。`calls[].output` 保留辅助模型给出的候选或发言，可用于追查最终选择。
- `messages` 是按会话序号读取的插件记录，`visible` 是浏览器实际渲染的名称与台词。每条用例均保存独立的原生截图，包括沉默和失败。真实模型输出会变化，复查时应结合输入判断发言的角色区分度、依据和新增信息。

在完整一轮结束后，以下命令比对原始生成、保存记录和浏览器文本，并生成验收文档及截图。把末尾参数设为 `--check` 可只校验。

```sh
node tests/live/report.mjs "$out" docs
```

## 主回复风格对照

使用上述宿主和模型连接，追加 `--main-style-ab`。每个 query 在两个干净的 DSH Web profile 中各运行一次，分别关闭和开启 `mainReplyStyle`。两边使用相同的可组合中文 persona「你是一个中文对话助手。」；早期卡片验收的「简短回答」设置只在原来的 12 例模式生效。

```sh
node tests/live/web.mjs tests/live/main-style-cases.json "$eval_dir/$tarball" "$out" --main-style-ab
```

每个 `*-off.json`、`*-on.json` 的 `mainReply` 是会话中实际保存的主回复，脚本将其与模型的文本流逐字比对。`visible` 是当次卡片，`calls[].hasMainStyle` 是各模型请求实际发送的系统提示是否含主回复风格段。每个分支还保留 Web 截图。产品决策、电影票取舍和借伞纸条供人工对读，另有一条在最后一轮才加入的生活对话，检验主回复能否分清已经发生和从未发生的事；最后一例核对单行 JSON。模型采样可能让两侧触发不同的技能。
