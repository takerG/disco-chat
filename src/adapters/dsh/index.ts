import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-session'
import type { VoiceMessage } from '../../message.js'

export const name = 'inner-voices'
export const inject = ['sessions', 'connection']

export function apply(ctx: Context): void {
  const rows = new Map<string, Map<number, VoiceMessage>>()
  const turns = new Map<string, number>()
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/start') turns.set(session.id, event.data.turn)
    if (event.type !== 'user/message' || event.data.source.kind !== 'user') return
    const turn = turns.get(session.id)
    const message: VoiceMessage = {
      schemaVersion: 1,
      id: session.id + '/' + event.seq + '/logic',
      source: 'inner-voices',
      sessionId: session.id,
      ...(turn === undefined ? {} : { turn, turnId: String(turn) }),
      voiceId: 'logic',
      triggerEventId: String(event.seq),
      check: { type: 'passive', success: true },
      content: '先区分已知事实和等待验证的假设。',
      createdAt: event.time,
      visual: { name: 'Logic', displayName: '逻辑', color: '#638EBD', portrait: 'logic' },
    }
    let messages = rows.get(session.id)
    if (!messages) rows.set(session.id, messages = new Map())
    messages.set(event.seq, message)
  })
  ctx.on('session/disposed', session => { rows.delete(session.id); turns.delete(session.id) })
  ctx.connection.fetch.register({
    path: '/api/inner-voices/messages',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async request => {
      const params = new URL(request.url).searchParams
      const session = params.get('sessionId')
      const seq = params.get('seq')
      if (!session || !seq || !/^\d+$/.test(seq)) return new Response(null, { status: 400 })
      const row = rows.get(session)?.get(Number(seq))
      return Response.json(row ? [row] : [], { headers: { 'cache-control': 'no-store' } })
    },
  })
}
