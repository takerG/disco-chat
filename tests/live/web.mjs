import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

const [casesPath, tarball, outputPath, mode] = process.argv.slice(2)
const mainStyleAB = mode === '--main-style-ab'
assert.ok(!mode || mainStyleAB, 'unknown evaluation mode')
if (!outputPath) throw new Error('Usage: node tests/live/web.mjs CASES.json PLUGIN.tgz OUTPUT_DIR [--main-style-ab]')
const cases = JSON.parse(await readFile(casesPath, 'utf8'))
assert.ok(Array.isArray(cases) && cases.length && cases.every(c => /^[a-zA-Z0-9_-]+$/.test(c.id) && typeof c.query === 'string' && c.query.trim()))
assert.equal(new Set(cases.map(c => c.id)).size, cases.length)
const scenarios = mainStyleAB ? cases.flatMap(item => [false, true].map(enabled => ({
  ...item, id: item.id + (enabled ? '-on' : '-off'), mainReplyStyle: enabled,
}))) : cases
const out = resolve(outputPath)
const cli = process.env.DSH_BIN || 'dsh'
const dshVersion = execFileSync(cli, ['--version'], { encoding: 'utf8' }).trim()
assert.equal(dshVersion, '0.2.2-rc.5', 'select the verified DSH version')
const target = new URL(process.env.DSH_LIVE_BASE_URL || 'https://api.deepseek.com/anthropic')
assert.ok(!target.username && !target.password && !target.search && !target.hash)
assert.ok(['http:', 'https:'].includes(target.protocol), 'model endpoint needs HTTP(S)')
const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
if (!loopback && target.origin !== 'https://api.deepseek.com') throw new Error('Use the official DeepSeek HTTPS service or a loopback Messages bridge')
if (!loopback && !process.env.DEEPSEEK_API_KEY) throw new Error('The official DeepSeek API requires an explicitly configured DEEPSEEK_API_KEY')
target.pathname = target.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') + '/v1/messages'
const world = await mkdtemp(join(tmpdir(), 'inner-voices-live-'))
const timeoutMs = Number(process.env.DSH_LIVE_TIMEOUT_MS || '45000')
assert.ok(Number.isInteger(timeoutMs) && timeoutMs >= 100 && timeoutMs <= 60000)
const rows = []
let current
let child
let browser
let page
await mkdir(out, { recursive: true })

// Observe the published model wire. Only text requests can reach the real provider.
// No card text or model response is supplied by this harness.
const relay = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/messages') return res.writeHead(404).end()
  const ctrl = new AbortController()
  res.on('close', () => { if (!res.writableEnded) ctrl.abort() })
  let obs
  try {
    const chunks = []
    for await (const part of req) chunks.push(part)
    const bytes = Buffer.concat(chunks)
    const body = JSON.parse(bytes)
    const system = JSON.stringify(body.system ?? '')
    const kind = /Inner Voices\s*\/\s*Route/i.test(system) ? 'route' : /Inner Voices\s*\/\s*Generate/i.test(system) ? 'generate' : 'assistant'
    const toolCount = body.tools?.length ?? 0
    obs = { kind, requestedModel: body.model, toolCount, startedAt: new Date().toISOString() }
    if (mainStyleAB) obs.hasMainStyle = system.includes('Inner Voices / Main Reply')
    current?.calls.push(obs)
    if (toolCount) throw new Error('Live evaluation rejected advertised tools: ' + body.tools.map(tool => tool.name).join(', '))
    const headers = { 'content-type': 'application/json', 'x-api-key': loopback ? 'isolated-loopback' : process.env.DEEPSEEK_API_KEY }
    for (const key of ['anthropic-version', 'anthropic-beta']) if (req.headers[key]) headers[key] = req.headers[key]
    const response = await fetch(target, { method: 'POST', redirect: 'error', signal: ctrl.signal, headers, body: bytes })
    obs.httpStatus = response.status
    if (!response.ok || !response.body) throw new Error('Model endpoint HTTP ' + response.status)
    // Model-only evaluation runs with a tool-free preset. Keep host tool invocation impossible
    // even if a provider sends an unsolicited tool_use block.
    const decoder = new TextDecoder()
    let buffered = ''
    let modelText = ''
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const forward = line => {
      if (line.startsWith('data:') && line.slice(5).trim() !== '[DONE]') {
        const event = JSON.parse(line.slice(5))
        if (event.content_block?.type === 'tool_use' || event.delta?.stop_reason === 'tool_use') throw new Error('Unsolicited tool output blocked')
        if (event.type === 'message_start') obs.reportedModel = event.message?.model
        if (event.type === 'message_stop') obs.complete = true
        if ((mainStyleAB || kind !== 'assistant') && modelText.length < 32768) {
          if (event.type === 'content_block_start' && event.content_block?.type === 'text') modelText += event.content_block.text ?? ''
          if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') modelText += event.delta.text ?? ''
        }
      }
      res.write(line + '\n')
    }
    for await (const part of response.body) {
      buffered += decoder.decode(part, { stream: true })
      const lines = buffered.split('\n')
      buffered = lines.pop()
      for (const line of lines) forward(line)
    }
    buffered += decoder.decode()
    if (buffered) forward(buffered)
    if (kind === 'assistant' && mainStyleAB) obs.reply = modelText
    if (kind !== 'assistant') {
      try {
        const result = JSON.parse(modelText.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, ''))
        obs.output = kind === 'route' ? result.candidates : result.voices
        if (kind === 'route') {
          if (Object.hasOwn(result, 'format')) obs.format = result.format
          if (Object.hasOwn(result, 'guest')) obs.guest = result.guest
        }
      } catch { obs.invalidJson = true }
    }
    res.end()
  } catch (error) {
    if (obs) obs.error = ctrl.signal.aborted ? 'request-cancelled' : String(error.message).slice(0, 140)
    if (!res.headersSent) res.writeHead(obs?.toolCount ? 400 : obs?.httpStatus || 502).end()
    else res.destroy()
  } finally {
    if (obs) obs.finishedAt = new Date().toISOString()
  }
})

function awaitLaunch() {
  return new Promise((ready, fail) => {
    let text = ''
    const timer = setTimeout(() => fail(new Error('DSH startup timed out')), 90000)
    const consume = chunk => {
      text = (text + chunk).slice(-20000)
      const url = /dsh web: (http:\/\/[^\s]+)/.exec(text)?.[1]
      if (url) { clearTimeout(timer); ready(url) }
    }
    child.stdout.on('data', consume)
    child.stderr.on('data', consume)
    child.once('error', error => { clearTimeout(timer); fail(error) })
    child.once('exit', code => { clearTimeout(timer); fail(new Error('DSH startup exited with ' + code)) })
  })
}

async function wait(check, message, ms = 150000) {
  const expiry = Date.now() + ms
  while (Date.now() < expiry) {
    const value = await check()
    if (value) return value
    await delay(150)
  }
  throw new Error(message)
}

async function rpc(method, args) {
  return page.evaluate(async ({ method, args }) => {
    const response = await fetch('/api/' + method, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method, payload: { args } }) })
    const body = await response.json()
    if (!body.result?.ok) throw new Error(method + ' ' + (body.result?.error?.code ?? response.status))
    return body.result.value
  }, { method, args })
}

const conversation = () => page.locator('[data-conversation-session]:visible').first()
async function submit(text) {
  const editor = conversation().locator('[data-composer-input][contenteditable="true"]:visible').first()
  const send = conversation().getByRole('button', { name: /^(发送消息|Send message)$/ })
  await editor.waitFor()
  await wait(async () => {
    if ((await editor.textContent()) !== text) await editor.fill(text)
    return (await editor.textContent()) === text && await send.isVisible() && await send.isEnabled()
  }, 'DSH composer never accepted draft', 25000)
  await send.click()
}

async function recordCase(item) {
  const row = { id: item.id, query: item.query, calls: [], startedAt: new Date().toISOString() }
  current = row
  row.sessionId = await wait(async () => {
    const id = await conversation().getAttribute('data-conversation-session')
    return id
  }, 'DSH did not select a fresh session', 25000)
  await submit(item.query)
  const active = item.query.startsWith('/voices check ')
  const events = await wait(async () => {
    const history = await rpc('session/page', { request: { address: { kind: 'session', sessionId: row.sessionId }, maxMessages: 12 } })
    const durable = history.records.filter(e => e.type === 'event').map(e => e.event)
    return durable.some(e => e.type === (active ? 'command/done' : 'turn/end')) ? durable : null
  }, 'DSH did not settle this turn')
  const anchor = events.find(e => active ? e.type === 'command/run' && e.data.name === 'voices' : e.type === 'user/message' && e.data.source.kind === 'user')
  assert.ok(anchor, 'authoritative session anchor missing')
  row.seq = anchor.seq
  const ending = events.find(e => e.type === (active ? 'command/done' : 'turn/end'))
  row.hostOutcome = active ? ending.data.kind : ending.data.reason.kind
  assert.ok(!events.some(e => e.type === 'tool/call'), 'tool execution in live evaluation')
  row.messages = await page.evaluate(async ({ sessionId, seq }) => {
    const qs = new URLSearchParams({ sessionId, seq })
    const res = await fetch('/api/inner-voices/messages?' + qs, { cache: 'no-store' })
    if (!res.ok) throw new Error('role history HTTP ' + res.status)
    return res.json()
  }, { sessionId: row.sessionId, seq: String(anchor.seq) })
  if (mainStyleAB) {
    const assistantCalls = row.calls.filter(call => call.kind === 'assistant')
    assert.equal(assistantCalls.length, 1, 'exactly one main model call per turn')
    assert.equal(assistantCalls[0].hasMainStyle, item.mainReplyStyle, 'main style on the wire')
    assert.ok(row.calls.filter(call => call.kind !== 'assistant').every(call => !call.hasMainStyle), 'auxiliary and main prompts stay separate')
    const message = events.findLast(event => event.type === 'assistant/message')?.data.message
    row.mainReplyStyle = item.mainReplyStyle
    row.mainReply = message?.content.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.ok(row.mainReply?.trim(), 'main reply missing')
    assert.equal(row.mainReply, assistantCalls[0].reply, 'saved main reply matches streamed model output')
    delete assistantCalls[0].reply
    await conversation().locator('[data-chat-flow-kind="assistant-step"]').last().waitFor({ state: 'visible' })
  }
  const cards = conversation().locator('[data-inner-voice]')
  await wait(async () => {
    if (await cards.count() !== row.messages.length) return false
    return cards.evaluateAll(nodes => nodes.every(node => node.getBoundingClientRect().height > 0
      && (!node.querySelector('img') || node.querySelector('img').naturalWidth > 0)))
  }, 'browser cards did not match plugin storage', 12000)
  row.visible = await cards.evaluateAll(nodes => nodes.map(node => ({
    id: node.dataset.innerVoice, title: node.getAttribute('aria-label'), content: node.querySelector('[data-inner-voice-content]').textContent,
  })))
  assert.deepEqual(row.visible.map(({ id, content }) => ({ id, content })), row.messages.map(message => ({ id: message.voiceId, content: message.content })))
  if (mainStyleAB) {
    const step = conversation().locator('[data-chat-flow-kind="assistant-step"]').last()
    const replyBox = await step.boundingBox()
    const cardBox = row.messages.length ? await cards.first().boundingBox() : null
    const top = Math.min(replyBox.y, cardBox?.y ?? replyBox.y)
    const height = Math.max(900, Math.ceil(replyBox.y + replyBox.height - top) + 350)
    await page.setViewportSize({ width: 1440, height: Math.min(height, 2000) })
    await step.scrollIntoViewIfNeeded()
  } else if (row.messages.length) await cards.first().scrollIntoViewIfNeeded()
  else if (row.hostOutcome === 'completed') {
    await conversation().locator('[data-chat-flow-kind="assistant-step"]').last().waitFor({ state: 'visible' })
  }
  row.screenshot = item.id + '.png'
  await page.screenshot({ path: join(out, row.screenshot), animations: 'disabled' })
  const auxiliary = row.calls.filter(call => call.kind !== 'assistant')
  if (row.hostOutcome !== (active ? 'success' : 'completed')) row.outcome = 'host-error'
  else if (auxiliary.some(call => call.error || !call.complete)) row.outcome = 'auxiliary-request-incomplete'
  else if (auxiliary.some(call => call.invalidJson || !Array.isArray(call.output))) row.outcome = 'invalid-model-output'
  else if (row.messages.length) row.outcome = 'voices-visible'
  else if (!auxiliary.length) row.outcome = 'no-auxiliary-call'
  else if (auxiliary.some(call => call.kind === 'generate')) row.outcome = 'no-visible-generation'
  else row.outcome = auxiliary[0].output.length ? 'candidates-returned-no-card' : 'router-returned-empty'
  for (const message of row.messages) {
    if (message.guest) assert.ok(row.visible.some(card => card.id === message.voiceId && card.title.includes(message.guest.name)))
  }
  row.finishedAt = new Date().toISOString()
  await writeFile(join(out, item.id + '.json'), JSON.stringify(row, null, 2) + '\n')
  console.log(item.id, row.hostOutcome, JSON.stringify(row.visible.map(v => v.id)), row.calls.map(c => c.kind + (c.complete ? ':ok' : ':incomplete')).join(','))
  rows.push(row)
}

async function closeHost() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const closed = new Promise(ok => child.once('close', ok))
    child.kill('SIGTERM')
    const force = setTimeout(() => child.kill('SIGKILL'), 5000)
    await closed
    clearTimeout(force)
  }
  child = undefined
}

try {
  await new Promise(ok => relay.listen(0, '127.0.0.1', ok))
  browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {})
  // A command-only Session can still be considered blank by Web's New Session action.
  // A fresh profile for every case guarantees isolation for both ordinary and active checks.
  for (const item of scenarios) {
    const root = join(world, item.id)
    await mkdir(root)
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, DSH_HOME: join(root, '.dsh'),
      DSH_AGENTS_HOME: join(root, '.agents'), DSH_TELEMETRY_DISABLED: '1',
      DEEPSEEK_API_KEY: 'local-transport', DEEPSEEK_BASE_URL: 'http://127.0.0.1:' + relay.address().port }
    execFileSync(cli, ['plugin', '--profile', 'web', 'add', resolve(tarball)], { env, cwd: root, timeout: 180000 })
    const patch = [
      { id: 'workspace-controller', config: { documentsDirectory: join(root, 'Documents') } },
      { id: 'preset-standard', config: { id: 'standard', order: 1, plugins: [{ id: 'persona', name: '@deepseek-ai/dsh-persona',
        config: mainStyleAB
          ? { prefix: '你是一个中文对话助手。', includeRuntimeContext: false }
          : { prefix: '你是一个对话助手。请用文字简短回答用户的问题。', complete: true, includeRuntimeContext: false } }] } },
      { id: 'tool-working-directory', disabled: true }, { id: 'session-title-llm', disabled: true },
      { id: 'session-log-deepseek', disabled: true },
      { id: 'inner-voices', config: { locale: 'zh', generation: { timeoutMs }, debug: { enabled: true },
        ...(mainStyleAB ? { mainReplyStyle: item.mainReplyStyle } : {}) } },
    ]
    const overlay = join(root, 'evaluation.json')
    await writeFile(overlay, JSON.stringify(patch))
    child = spawn(cli, ['web', '--patch', overlay, '--no-open', '--port', '0'], { env, cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    const launch = await awaitLaunch()
    page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } })
    await page.goto(launch)
    await page.getByRole('button', { name: /^(继续|Continue)$/ }).click()
    await recordCase(item)
    await page.close()
    await closeHost()
  }
  await writeFile(join(out, 'run.json'), JSON.stringify({
    id: randomUUID(), dsh: dshVersion, timeoutMs, packageSha256: createHash('sha256').update(await readFile(tarball)).digest('hex'),
    completed: rows.length, ids: rows.map(row => row.id),
  }, null, 2) + '\n')
} finally {
  await browser?.close()
  await closeHost()
  relay.closeAllConnections()
  relay.close()
  await rm(world, { recursive: true, force: true })
}
