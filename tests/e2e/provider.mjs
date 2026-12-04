import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

export const viewpoints = {
  logic: '先做一次负载对照实验，确认瓶颈出现在状态同步。',
  vigilance: '先在隔离副本上验一次恢复流程，再讨论删除时间。',
  endurance: '留一点力气给回程。走到下一个路口，再听听呼吸。',
  intuition: '照片朝下的时候，你反而更容易想起那张脸。',
  electrochemistry: '那点甜味，光是想一想便已经到了舌尖上。',
}
export const portraitGuests = [
  { object: 'badge', voiceId: 'intuition', guest: { name: '旧工牌', anchor: '工牌' },
    query: '抽屉里的工牌又在问我今天怎么迟到了。', content: '我还挂着你的名字。你今天又想替谁打卡？' },
  { object: 'fridge', voiceId: 'electrochemistry', guest: { name: '冰箱', anchor: '冰箱' },
    query: '我刚放下晚餐的碗，冰箱就替那块蛋糕吆喝起来了。', content: '只开条门缝吧，看看你为明天留的那块蛋糕。' },
]
export const hostReply = 'The main assistant has completed its response.'
export const silentQuery = '请把“周一开会”这句话翻译成英语。'

async function streamText(response, text, model) {
  const event = value => response.write('data: ' + JSON.stringify(value) + '\n\n')
  const delta = part => event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } })
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  event({ type: 'message_start', message: { id: 'local-fixture', model, usage: { input_tokens: 3, output_tokens: 0 } } })
  event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
  if (text === hostReply) {
    delta('The ')
    await delay(200)
    delta(text.slice(4))
  } else {
    delta(text)
  }
  event({ type: 'content_block_stop', index: 0 })
  event({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 10 } })
  event({ type: 'message_stop' })
  response.end()
}

/** A test-only Messages endpoint. Records facts, not chat transcripts or request headers. */
export async function startProvider() {
  const calls = []
  const cancelHolds = new Set()
  let abortTest = false
  let malformed = false
  let nextSpeechDelay = 0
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
    // DeepSeek can keep the initial system prefix and send complete updates inside history.
    const update = data.messages.findLast(message => message.role === 'system'
      && message.content.some(block => block.type === 'text' && block.text))
    const effectiveSystem = update ? JSON.stringify(update.content) : system
    const record = {
      kind,
      hasMainReplyStyle: effectiveSystem.includes('Inner Voices / Main Reply'),
      backgroundSession: messages.includes('concurrent-session-marker'),
      userMessageCount: data.messages.filter(message => message.role === 'user').length,
      hasTools: Boolean(data.tools?.length),
      hasSessionLog: Object.hasOwn(data, 'dsh_session_log'),
      containsGeneratedVoice: [...Object.values(viewpoints), ...portraitGuests.map(item => item.content)]
        .some(text => system.includes(text) || messages.includes(text)),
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
    if (kind === 'route' || kind === 'generate') {
      const content = data.messages[0].content
      const scene = JSON.parse(typeof content === 'string' ? content : content.find(block => block.type === 'text').text)
      const item = portraitGuests.find(example => example.query === scene.text)
      if (kind === 'route') {
        text = JSON.stringify(scene.text === silentQuery ? { format: 'silent', candidates: [] } : {
          format: item ? 'guest' : 'solo', guest: item?.guest,
          candidates: [{ voiceId: item?.voiceId ?? 'logic', relevance: 1, importance: 1, reason: 'Check this perspective.' }],
        })
      } else {
        text = JSON.stringify({ voices: scene.roles.map(role => ({
          voiceId: role.id, content: role.guest && item ? item.content : viewpoints[role.id],
        })) })
      }
    }
    if (malformed && kind === 'route') {
      malformed = false
      text = '{malformed route'
    }
    if (kind === 'generate' && nextSpeechDelay) {
      const ms = nextSpeechDelay
      nextSpeechDelay = 0
      await delay(ms)
    }
    await streamText(response, text, data.model)
    record.replied = true
  })
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok) })
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    calls,
    hold() { abortTest = true },
    delayNextSpeech(ms) { nextSpeechDelay = ms },
    returnMalformedRoute() { malformed = true },
    release() { abortTest = false; for (const release of cancelHolds) release() },
    async close() {
      server.closeAllConnections()
      await new Promise(ok => server.close(ok))
    },
  }
}
