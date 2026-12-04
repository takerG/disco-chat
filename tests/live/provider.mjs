/**
 * Optional evaluation-only bridge for a locally configured DeepSeek Harness installation.
 * The official adapter owns credential resolution and authenticated HTTPS to DeepSeek.
 * This process accepts text-only Messages calls on a random loopback path.
 */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const packages = process.argv[2]
if (!packages) throw new Error('Usage: node tests/live/provider.mjs /path/to/existing/node_modules/@deepseek-ai')
const root = resolve(packages)
const { version } = JSON.parse(await readFile(join(root, 'dsh-llm/package.json'), 'utf8'))
if (!['0.1.0-rc.6', '0.2.2-rc.5'].includes(version)) throw new Error('Unsupported bridge adapter version: ' + version)
const modern = version === '0.2.2-rc.5'
const adapter = modern ? 'dsh-llm-deepseek-api-key' : 'dsh-llm-deepseek'
for (const pkg of ['dsh-llm', adapter, 'dsh-credentials-local']) {
  const manifest = JSON.parse(await readFile(join(root, pkg, 'package.json'), 'utf8'))
  if (manifest.name !== '@deepseek-ai/' + pkg || manifest.version !== version) {
    throw new Error('This bridge was verified with @deepseek-ai/' + pkg + '@' + version)
  }
}
const load = name => import(pathToFileURL(join(root, name, 'lib/index.js')))
const [{ Context }, { default: credentials }, llm, official] = await Promise.all(
  ['cordis', 'dsh-credentials-local', 'dsh-llm', adapter].map(load),
)
const ctx = new Context()
await ctx.plugin(credentials, { watch: false })
await ctx.plugin(llm.LlmRuntime)
const model = modern ? 'deepseek-flash' : 'deepseek-v4-flash'
await ctx.plugin(official, {
  baseURL: modern ? 'https://api.deepseek.com/anthropic' : 'https://api.deepseek.com',
  thinking: 'disabled', reasoningEffort: 'off',
  ...(modern ? { models: [{ id: model, inputModalities: ['text'] }] } : {}),
})
const prefix = '/' + randomUUID()

function textBlocks(input) {
  if (typeof input === 'string') return [{ type: 'text', text: input }]
  if (!Array.isArray(input) || input.some(row => row?.type !== 'text' || typeof row.text !== 'string')) {
    throw new Error('text-only')
  }
  return input.map(({ text }) => ({ type: 'text', text }))
}
const server = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== prefix + '/v1/messages') return res.writeHead(404).end()
  const abort = new AbortController()
  res.on('close', () => { if (!res.writableEnded) abort.abort() })
  const started = Date.now()
  let kind = 'request'
  try {
    const chunks = []
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 160000) return res.writeHead(413).end()
      chunks.push(chunk)
    }
    const body = JSON.parse(Buffer.concat(chunks))
    if (body.tools?.length || 'dsh_session_log' in body || !Array.isArray(body.messages) || !body.messages.length) {
      return res.writeHead(400).end('Only text-only inference is supported')
    }
    const system = textBlocks(body.system ?? '').map(b => b.text).join('\n')
    kind = system.includes('Inner Voices / Route') ? 'route' : system.includes('Inner Voices / Generate') ? 'generate' : 'host'
    const messages = body.messages.map(({ role, content }) => {
      if (role !== 'user' && role !== 'assistant') throw new Error('message-role')
      return { role, content: textBlocks(content) }
    })
    const maxTokens = Number(body.max_tokens)
    if (!Number.isSafeInteger(maxTokens) || maxTokens <= 0) return res.writeHead(400).end('Invalid max_tokens')
    const options = { provider: 'deepseek-official', model, system, messages, maxTokens,
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(60000)]) }
    const stream = ctx.llm.stream(options)
    const event = value => res.write('data: ' + JSON.stringify(value) + '\n\n')
    let text = '', usage, finish
    for await (const chunk of stream) {
      if (chunk.type === 'block-end' && chunk.block.type === 'text') text += chunk.block.text
      if (chunk.type === 'usage') usage = chunk.usage
      if (chunk.type === 'finish') finish = chunk.reason
    }
    if (abort.signal.aborted) return
    if (!text || !['stop', 'max-tokens'].includes(finish?.kind)) throw new Error('inference-failed')
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    event({ type: 'message_start', message: { id: randomUUID(), model, usage: { input_tokens: usage?.inputTokens ?? 0,
      cache_read_input_tokens: usage?.cacheReadTokens ?? 0, output_tokens: 0 } } })
    event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })
    event({ type: 'content_block_stop', index: 0 })
    event({ type: 'message_delta', delta: { stop_reason: finish.kind === 'stop' ? 'end_turn' : 'max_tokens' },
      usage: { output_tokens: usage?.outputTokens ?? 0 } })
    event({ type: 'message_stop' })
    res.end()
    console.error(JSON.stringify({ kind, model, ms: Date.now() - started, finish: finish.kind }))
  } catch {
    if (!res.destroyed && !res.headersSent) res.writeHead(502).end('Live evaluation inference failed')
  }
})
await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok) })
console.log('http://127.0.0.1:' + server.address().port + prefix)
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  server.closeAllConnections()
  server.close(() => void ctx.fiber.dispose())
})
