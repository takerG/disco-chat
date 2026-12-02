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

## 通过已登录的旧版 DSH 运行

本次实测采用这个入口。需要已安装的官方 `0.1.0-rc.6` 模型和凭据包，以及其能使用的 DeepSeek API key。以下 macOS 命令以系统沙箱保护旧 profile 的文件，模型调用由旧版 DSH 官方适配器直接发往 `https://api.deepseek.com/chat/completions`。桥接程序绑定本机随机端口和随机路径，以 `deepseek-v4-flash`、关闭思考模式转发纯文本请求。实际安装和运行 Inner Voices 的 Web 宿主仍是 `0.2.2-rc.5`。

```sh
(
  set -e
  trap 'kill "$bridge_pid" 2>/dev/null || true' EXIT
  /usr/bin/sandbox-exec \
    -p "(version 1)(allow default)(deny file-write* (subpath \"$HOME/.dsh\"))" \
    "$(command -v node)" tests/live/provider.mjs \
    "$HOME/.dsh/profiles/node_modules/@deepseek-ai" > "$eval_dir/endpoint" &
  bridge_pid=$!
  while [ ! -s "$eval_dir/endpoint" ]; do
    kill -0 "$bridge_pid" || exit 1
    sleep 0.2
  done
  DSH_LIVE_BASE_URL="$(cat "$eval_dir/endpoint")" \
    node tests/live/web.mjs tests/live/cases.json "$eval_dir/$tarball" "$out"
)
```

默认每条检定的路由和生成合计限时 8 秒。`DSH_LIVE_TIMEOUT_MS` 可在复查慢请求时显式覆盖此值。比较不同版本时，使用相同模型、时限和用例文件，并指定独立输出目录。

## 阅读结果

- `run.json` 记录宿主版本、插件包 SHA-256、检定时限和已完成的用例编号。
- `01.json` 至 `12.json` 中的 `query` 是输入，`hostOutcome` 是宿主完成状态，`outcome` 说明角色发言、沉默或请求失败的原因类别。`calls` 记录主 Agent、路由和生成请求的状态、首尾时间及模型标识。`calls[].output` 保留辅助模型给出的候选或发言，可用于追查最终选择。
- `messages` 是按会话序号读取的插件记录，`visible` 是浏览器实际渲染的名称与台词。每条用例均保存独立的原生截图，包括沉默和失败。真实模型输出会变化，复查时应结合输入判断发言的角色区分度、依据和新增信息。

在完整一轮结束后，以下命令比对原始生成、保存记录和浏览器文本，并生成验收文档及截图。把末尾参数设为 `--check` 可只校验。

```sh
node tests/live/report.mjs "$out" docs
```
