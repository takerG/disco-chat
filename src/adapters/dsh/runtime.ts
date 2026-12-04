import type { Context } from '@deepseek-ai/cordis'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-commands'
import { isAgentLoopRequest } from '@deepseek-ai/dsh-llm'
import type { Session } from '@deepseek-ai/dsh-session'
import { setTimeout as delay } from 'node:timers/promises'
import type { VoicesEngine } from '../../core/engine.js'
import type { VoicesConfig } from '../../core/config.js'
import { mainReplyStyle } from '../../core/main-reply-style.js'
import type { VoiceMessage } from '../../message.js'
import { registerHistory } from './history.js'
import { modelFor, recentContext, textContent } from './model.js'

interface Job {
  voiceId?: string
  abort: AbortController
  result: Promise<VoiceMessage[]>
}

interface SessionWork {
  turn: number
  inTurn: boolean
  step?: { signal: AbortSignal; route: Readonly<ModelSelection> }
  jobs: Map<number, Job>
  commands: Map<string, number>
}

function cancel(work: SessionWork, voiceId?: string) {
  for (const job of work.jobs.values()) {
    if (!voiceId || job.voiceId === voiceId) job.abort.abort()
  }
}

/**
 * A user entry or a real slash command already owns a stable Session sequence.
 * Resolve that exact anchor from the independent sidecar, even after a Web reload.
 */
export function connect(ctx: Context, config: VoicesConfig, engine: VoicesEngine, close: () => Promise<void>): void {
  const sessions = new Map<string, SessionWork>()
  const lifetime = new AbortController()
  const tasks = new Set<Promise<unknown>>()
  if (config.mainReplyStyle) {
    ctx.inject(['systemPrompt'], child => {
      child.systemPrompt.section({
        name: 'inner-voices:main-reply-style',
        order: child.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 1,
        interpolate: false,
        text({ agent, modelSelection }) {
          if (!agent || !modelSelection || agent.session.header.origin === 'subagent') return ''
          try {
            return engine.isEnabled(agent.session.id) ? mainReplyStyle : ''
          } catch {
            // A sidecar storage failure must not prevent the host from answering.
            return ''
          }
        },
      })
    })
  }
  const stateFor = (session: Session): SessionWork => {
    let state = sessions.get(session.id)
    if (!state) {
      state = { turn: 0, inTurn: false, jobs: new Map(), commands: new Map() }
      sessions.set(session.id, state)
    }
    return state
  }
  function track<T>(task: Promise<T>): Promise<T> {
    tasks.add(task)
    void task.then(() => tasks.delete(task), () => tasks.delete(task))
    return task
  }
  function check(session: Session, seq: number, text: string, route: Readonly<ModelSelection> | undefined,
    options: { voiceId?: string; signal?: AbortSignal; excludeId?: string } = {}): Promise<VoiceMessage[]> {
    const work = stateFor(session)
    const active = work.jobs.get(seq)
    if (active) return active.result
    const abort = new AbortController()
    const signals = [lifetime.signal, abort.signal]
    if (work.step) signals.push(work.step.signal)
    if (options.signal) signals.push(options.signal)
    const signal = AbortSignal.any(signals)
    const turn = work.turn
    const turnId = work.inTurn ? String(turn) : 'command:' + seq
    const result = track(Promise.resolve().then(() => {
      signal.throwIfAborted()
      return engine.check({
        sessionId: session.id, seq, turn, turnId, text, voiceId: options.voiceId,
        context: () => recentContext(session, options.excludeId), signal,
      }, modelFor(ctx, route))
    }).catch(() => {
      if (!signal.aborted && config.debug.enabled) ctx.logger.warn('inner_voices.error', { code: 'check_failed', seq })
      return []
    }).finally(() => work.jobs.delete(seq)))
    work.jobs.set(seq, { abort, result, voiceId: options.voiceId })
    return result
  }

  ctx.on('agent/pre-step', ({ agent, signal, modelSelection, turn }, next) => {
    if (!lifetime.signal.aborted && agent.session.header.origin !== 'subagent') {
      const state = stateFor(agent.session)
      state.turn = turn
      state.inTurn = true
      state.step = { signal, route: modelSelection }
    }
    return next()
  })

  ctx.on('llm/stream', (request, next) => {
    if (!request.sessionId || request.purpose !== undefined) return next()
    const work = sessions.get(request.sessionId)
    if (!work?.jobs.size) return next()
    // Electron's bundled loop and an installed plugin can load separate copies of the LLM
    // module (and its request-identity WeakSet). The loop also stamps the exact turn signal
    // from pre-step and the session's tool history on the ordinary conversation request.
    const sameStep = request.signal !== undefined && request.signal === work.step?.signal && request.toolHistory !== undefined
    if (!isAgentLoopRequest(request) && !sameStep) return next()
    const pending = [...work.jobs.values()].filter(job => !job.voiceId && !job.abort.signal.aborted)
    if (!pending.length) return next()
    return (async function* () {
      // The host has appended the human message and assigned its seq before starting this stream.
      // Bound the wait even if a storage write stalls beyond the inference timeout.
      const settled = new AbortController()
      const signals = [settled.signal, lifetime.signal]
      if (request.signal) signals.push(request.signal)
      try {
        await Promise.race([
          Promise.all(pending.map(job => job.result)),
          delay(config.generation.timeoutMs, undefined, { signal: AbortSignal.any(signals) }).catch(() => {}),
        ])
      } finally { settled.abort() }
      request.signal?.throwIfAborted()
      yield* next()
    })()
  })

  ctx.on('session/event', (session, event) => {
    if (lifetime.signal.aborted || session.header.origin === 'subagent') return
    switch (event.type) {
      case 'turn/start': {
        const work = stateFor(session)
        cancel(work)
        work.turn = event.data.turn
        work.inTurn = true
        work.step = undefined
        break
      }
      case 'user/message': {
        if (!config.triggers.userMessage || event.surfaceOp !== 'append' || event.data.source.kind !== 'user') break
        const step = stateFor(session).step
        if (step) void check(session, event.seq, textContent(event.data.content, 3200), step.route, { excludeId: event.data.id })
        break
      }
      case 'turn/end': {
        const work = stateFor(session)
        work.inTurn = false
        if (event.data.reason.kind !== 'completed' && event.data.reason.kind !== 'max-tokens') cancel(work)
        work.step = undefined
        break
      }
      case 'command/run':
        if (event.data.name === 'voices') stateFor(session).commands.set(event.data.commandId, event.seq)
        break
      case 'command/done':
        sessions.get(session.id)?.commands.delete(event.data.commandId)
        break
    }
  })

  ctx.commands.register({
    name: 'voices', description: 'Inner Voices · 认知角色', input: { hint: 'check <voice> [question] | status | help' },
    handler({ agent, rawInput, commandId, signal }) {
      if (lifetime.signal.aborted) return { kind: 'error', text: 'Inner Voices 正在关闭。' }
      if (agent.session.header.origin === 'subagent') return { kind: 'error', text: 'Inner Voices requires a primary session.' }
      const work = stateFor(agent.session)
      const line = rawInput.trim()
      if (/^check(?:\s|$)/i.test(line)) {
        const match = /^check\s+(\S{1,64})(?:\s+([\s\S]*))?$/i.exec(line)
        const seq = work.commands.get(commandId)
        if (!match || seq === undefined) return { kind: 'error', text: '/voices check <voice-id> [question]' }
        const voiceId = engine.resolveVoice(match[1])
        if (!voiceId) return { kind: 'error', text: '未找到该角色，可用 /voices list 查看名称与 ID。' }
        if (!work.inTurn) work.turn = ctx.agents.turnBoundaryOf(agent.session).lastTurn
        const result = check(agent.session, seq, (match[2] ?? '').slice(0, 3200), agent.model.current(), {
          voiceId, signal,
        })
        return result.then(messages => ({
          kind: 'success' as const,
          ...(messages.length ? {} : { text: '本次没有可展示的观点，可用 /voices status 检查设置。' }),
        }))
      }
      if (line === 'off' || line === 'reset') cancel(work)
      const disabled = /^disable\s+(\S{1,64})$/.exec(line)
      const disabledId = disabled && engine.resolveVoice(disabled[1])
      if (disabledId) cancel(work, disabledId)
      return track(engine.command(agent.session.id, line)).then(
        text => ({ kind: 'success' as const, text }),
        () => ({ kind: 'error' as const, text: '无法读取或保存角色设置，请重试。' }),
      )
    },
  })

  registerHistory(ctx, async (id, seq) => {
    await sessions.get(id)?.jobs.get(seq)?.result
    return engine.history(id, seq)
  })
  ctx.on('session/disposed', session => {
    const work = sessions.get(session.id)
    if (work) cancel(work)
    sessions.delete(session.id)
  })
  ctx.effect(() => async () => {
    lifetime.abort()
    await Promise.allSettled(tasks)
    sessions.clear()
    await close()
  }, 'inner-voices: settle session work and close storage')
}
