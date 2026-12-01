import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-commands'
import { resolveConfig } from '../../core/config.js'
import { buildRegistry } from '../../core/registry.js'
import type { VoiceMessage } from '../../message.js'
import { registerHistory } from './history.js'

export { Config } from '../../core/config.js'
export const name = 'inner-voices'
export const inject = ['sessions', 'connection', 'commands']

export function apply(ctx: Context, input?: unknown): void {
  const config = resolveConfig(input)
  const registry = buildRegistry(config.personas)
  const enabled = new Map<string, boolean>()
  const rows = new Map<string, Map<number, VoiceMessage>>()
  const turns = new Map<string, number>()
  ctx.commands.register({
    name: 'voices', description: 'Inner Voices', input: { hint: 'on | off | list' },
    handler({ agent, rawInput }) {
      const command = rawInput.trim()
      if (command === 'list') return { kind: 'success', text: [...registry.keys()].join(', ') }
      if (command !== 'on' && command !== 'off') return { kind: 'error', text: '/voices on | off | list' }
      enabled.set(agent.session.id, command === 'on')
      return { kind: 'success', text: 'Inner Voices ' + command }
    },
  })
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/start') turns.set(session.id, event.data.turn)
    if (event.type !== 'user/message' || event.surfaceOp !== 'append' || event.data.source.kind !== 'user') return
    if (!(enabled.get(session.id) ?? config.enabled)) return
    const voice = registry.get('logic')
    if (!voice || config.voices[voice.id]?.enabled === false) return
    const turn = turns.get(session.id)
    const message: VoiceMessage = {
      schemaVersion: 1,
      id: session.id + '/' + event.seq + '/' + voice.id,
      source: 'inner-voices',
      sessionId: session.id,
      ...(turn === undefined ? {} : { turn, turnId: String(turn) }),
      voiceId: voice.id,
      triggerEventId: String(event.seq),
      check: { type: 'passive', success: true },
      content: '先区分已知事实和等待验证的假设。',
      createdAt: event.time,
      visual: { name: voice.name, displayName: voice.displayName, ...voice.visual },
      appearance: config.appearance,
    }
    let messages = rows.get(session.id)
    if (!messages) rows.set(session.id, messages = new Map())
    messages.set(event.seq, message)
  })
  ctx.on('session/disposed', session => {
    rows.delete(session.id)
    turns.delete(session.id)
    enabled.delete(session.id)
  })
  registerHistory(ctx, (sessionId, seq) => {
    const row = rows.get(sessionId)?.get(seq)
    return row ? [row] : []
  })
}
