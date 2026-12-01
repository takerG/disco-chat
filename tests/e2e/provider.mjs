import { createServer } from 'node:http'

export const viewpoints = {
  logic: '先做一次负载对照实验，确认瓶颈出现在状态同步。',
  vigilance: '先在隔离副本上验一次恢复流程，再讨论删除时间。',
}
export const hostReply = 'The main assistant has completed its response.'

function streamText(response, text, model) {
  const events = [
    { type: 'message_start', message: { id: 'local-fixture', model, usage: { input_tokens: 3, output_tokens: 0 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 10 } },
    { type: 'message_stop' },
  ]
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  response.end(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''))
}

/** A test-only Messages endpoint. Records facts, not chat transcripts or request headers. */
export async function startProvider() {
  const calls = []
  const cancelHolds = new Set()
  let abortTest = false
  let malformed = false
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url !== '/v1/messages') {
      response.writeHead(404).end()
      return
    }
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const data = JSON.parse(Buffer.concat(chunks))
    const system = JSON.stringify(data.system ?? '')
    const messages = JSON.stringify(data.messages ?? [])
    const kind = system.includes('Inner Voices / Route') ? 'route'
      : system.includes('Inner Voices / Generate') ? 'generate'
        : data.tools?.length ? 'assistant' : 'title'
    const record = {
      kind,
      backgroundSession: messages.includes('concurrent-session-marker'),
      userMessageCount: data.messages.filter(message => message.role === 'user').length,
      hasTools: Boolean(data.tools?.length),
      hasSessionLog: Object.hasOwn(data, 'dsh_session_log'),
      containsGeneratedVoice: Object.values(viewpoints).some(text => system.includes(text) || messages.includes(text)),
      aborted: false,
      replied: false,
    }
    calls.push(record)
    if (abortTest && (kind === 'assistant' || kind === 'route')) {
      // Keep the provider open until the real Web stop button aborts the turn.
      // release() also permits a stale model result to finish, verifying it cannot publish.
      const { promise, resolve } = Promise.withResolvers()
      cancelHolds.add(resolve)
      response.on('close', () => { record.aborted = !response.writableEnded; resolve() })
      await promise
      cancelHolds.delete(resolve)
      if (response.destroyed) return
    }
    let text = 'Architecture review'
    if (kind === 'assistant') text = hostReply
    if (kind === 'route') text = JSON.stringify({
      candidates: [{ voiceId: 'logic', relevance: 1, importance: 1, reason: 'Verify the change against measured constraints.' }],
    })
    if (kind === 'generate') text = JSON.stringify({
      voices: Object.entries(viewpoints).map(([voiceId, content]) => ({ voiceId, content })),
    })
    if (malformed && kind === 'route') {
      malformed = false
      text = '{malformed route'
    }
    streamText(response, text, data.model)
    record.replied = true
  })
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok) })
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    calls,
    hold() { abortTest = true },
    returnMalformedRoute() { malformed = true },
    release() { abortTest = false; for (const release of cancelHolds) release() },
    async close() {
      server.closeAllConnections()
      await new Promise(ok => server.close(ok))
    },
  }
}
