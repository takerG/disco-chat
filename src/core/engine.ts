import type { VoiceMessage } from '../message.js'
import type { VoicesConfig } from './config.js'
import { callModel, generationPrompt, ModelOutputLimitError, parseRoute, parseSpeech, roleSummary, routePrompt, type VoiceModel } from './model.js'
import { buildRegistry, resolveVoiceId, type Persona } from './registry.js'
import { effectiveSettings, normalizeIdea, quickSkip, selectVoices, type Selection } from './selection.js'
import { emptyState, type SessionState, type VoiceStore } from './state.js'

export interface CheckInput {
  sessionId: string
  seq: number
  turn: number
  turnId: string
  text: string
  context: string | (() => string)
  voiceId?: string
  signal: AbortSignal
}

function turnUsage(state: SessionState, turnId: string) {
  let calls = 0
  let messages = 0
  for (const event of Object.values(state.events)) {
    if (event.turnId === turnId) {
      calls += event.calls
      messages += event.messages.length
    }
  }
  return { calls, messages }
}

export class VoicesEngine {
  private readonly registry: Map<string, Persona>

  constructor(private readonly config: VoicesConfig, private readonly store: VoiceStore,
    private readonly random = Math.random, private readonly debug?: (name: string, fields: Record<string, unknown>) => void) {
    this.registry = buildRegistry(config.personas, index => debug?.('invalid-persona', { index }))
  }

  resolveVoice(token: string): string | undefined {
    return resolveVoiceId(this.registry, token)
  }

  history(sessionId: string, seq: number): VoiceMessage[] {
    return this.store.read(sessionId).events[seq]?.messages ?? []
  }

  isEnabled(sessionId: string): boolean {
    return this.store.read(sessionId).enabled ?? this.config.enabled
  }

  private enabledRoles(state: SessionState): Persona[] {
    if (!(state.enabled ?? this.config.enabled)) return []
    return [...this.registry.values()].filter(v => effectiveSettings(v, state, this.config).enabled)
  }

  private async reserve(input: CheckInput, first: boolean, signal: AbortSignal): Promise<boolean> {
    let admitted = false
    await this.store.change(input.sessionId, state => {
      const event = state.events[input.seq]
      const usage = turnUsage(state, input.turnId)
      if (signal.aborted || !(state.enabled ?? this.config.enabled) || (first ? !!event : !event)
        || usage.calls >= this.config.generation.maxExtraCallsPerTurn || usage.messages >= this.config.checks.maxVoicesPerTurn) return state
      admitted = true
      const record = { turnId: input.turnId, calls: (event?.calls ?? 0) + 1, messages: event?.messages ?? [] }
      return { ...state, events: { ...state.events, [input.seq]: record } }
    })
    return admitted
  }

  async check(input: CheckInput, model: VoiceModel): Promise<VoiceMessage[]> {
    const { checks, generation } = this.config
    const active = input.voiceId !== undefined
    if (input.signal.aborted || !checks.maxVoicesPerEvent || !checks.maxVoicesPerTurn || !generation.maxExtraCallsPerTurn) return []
    if (active ? !checks.activeEnabled : !checks.passiveEnabled || !this.config.triggers.userMessage || quickSkip(input.text)) return []
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(new Error('voice-timeout')), generation.timeoutMs)
    const signal = AbortSignal.any([input.signal, deadline.signal])
    const fields = { sessionId: input.sessionId, turnId: input.turnId, eventId: input.seq }
    const log = (name: string, data = {}) => { if (this.config.debug.enabled) this.debug?.(name, { ...fields, ...data }) }
    const request = (stage: 'route' | 'generate', system: string, payload: unknown) =>
      callModel(model, { stage, system, input: JSON.stringify(payload), maxTokens: generation.maxOutputTokens, signal })
    try {
      const state = this.store.read(input.sessionId)
      const roles = this.enabledRoles(state)
      const requestedId = input.voiceId === undefined ? undefined : this.resolveVoice(input.voiceId)
      const requested = roles.find(voice => voice.id === requestedId)
      if (!roles.length || (active && !requested) || state.events[input.seq]) return []
      if (!await this.reserve(input, true, signal)) return []
      const context = typeof input.context === 'string' ? input.context : input.context()
      const scene = { text: input.text.slice(0, 3000), context: context.slice(-5000) }
      const previous = Object.values(state.events).flatMap(event => event.messages).slice(-4).map(row => row.content)
      let selected: Selection[]
      if (requested) {
        selected = [{ voice: requested }]
      } else {
        const routed = parseRoute(await request('route', routePrompt, { ...scene, previous,
          allowGuests: checks.dynamicVoices, roles: roles.map(voice => ({
            ...roleSummary(voice), hints: voice.activationHints, ...effectiveSettings(voice, state, this.config),
          })) }))
        log('route.completed', { candidates: routed.length })
        const current = this.store.read(input.sessionId)
        const limit = Math.min(checks.maxVoicesPerEvent, checks.maxVoicesPerTurn - turnUsage(current, input.turnId).messages)
        selected = selectVoices(routed, this.registry, current, this.config, input.turn, limit, this.random, scene.text)
        log('check.completed', { selected: selected.length })
        if (!selected.length || !await this.reserve(input, false, signal)) return []
      }
      const generated = parseSpeech(await request('generate', generationPrompt(this.config.locale), {
        ...scene, previous, roles: selected.map(({ voice, perspective, guest }) => ({
          ...roleSummary(voice), persona: voice.personaPrompt, strengths: voice.strengths, biases: voice.biases, perspective, guest,
        })),
      }))
      signal.throwIfAborted()
      const rows: VoiceMessage[] = []
      await this.store.change(input.sessionId, current => {
        const event = current.events[input.seq]
        if (!event || event.messages.length || signal.aborted || !(current.enabled ?? this.config.enabled)) return current
        const room = checks.maxVoicesPerTurn - turnUsage(current, input.turnId).messages
        const voices = { ...current.voices }
        const seen = new Set(previous.map(normalizeIdea))
        for (const { voice, score, threshold, guest } of selected) {
          const { enabled, lastTurn } = effectiveSettings(voice, current, this.config)
          if (!enabled || (!active && lastTurn !== undefined && input.turn - lastTurn <= checks.cooldownTurns)) continue
          const speech = generated.find(line => line.voiceId === voice.id)
          if (!speech || rows.length >= room) continue
          const idea = normalizeIdea(speech.content)
          if (!idea || seen.has(idea)) continue
          seen.add(idea)
          const at = Date.now()
          rows.push({ schemaVersion: 1, id: JSON.stringify([input.sessionId, input.seq, voice.id]),
            source: 'inner-voices', sessionId: input.sessionId, turn: input.turn, turnId: input.turnId,
            triggerEventId: String(input.seq), voiceId: voice.id, ...(guest ? { guest } : {}), content: speech.content, createdAt: at,
            check: { type: active ? 'active' : 'passive', success: true, ...score === undefined ? {} : { score, threshold } },
            locale: this.config.locale, visual: { ...voice.visual, name: voice.name, displayName: voice.displayName }, appearance: this.config.appearance })
          voices[voice.id] = { ...voices[voice.id], lastTurn: input.turn, count: (voices[voice.id]?.count ?? 0) + 1, lastActivatedAt: at }
        }
        return rows.length ? { ...current, voices, events: { ...current.events, [input.seq]: { ...event, messages: rows } } } : current
      }, signal)
      log('voice.generated', { count: rows.length })
      return rows
    } catch (error) {
      let reason = 'model-or-storage-error'
      if (signal.aborted) {
        reason = deadline.signal.aborted && signal.reason === deadline.signal.reason ? 'timeout' : 'cancelled'
      } else if (error instanceof ModelOutputLimitError) {
        reason = 'max-tokens'
      }
      log('voice.skipped', { reason })
      return []
    } finally { clearTimeout(timer) }
  }

  async command(sessionId: string, input: string): Promise<string> {
    const [action = 'help', token, value, ...extra] = input.trim().split(/\s+/)
    const state = this.store.read(sessionId)
    if ((!action || action === 'help') && !token) return '/voices on | off | status | list | check <id> [问题] | enable <id> | disable <id> | level <id> <0–10> | reset'
    if (!token && (action === 'list' || action === 'status')) {
      const rows = [...this.registry.values()].map(voice => {
        const role = effectiveSettings(voice, state, this.config)
        return `${voice.id} · ${voice.displayName} · ${role.enabled ? 'on' : 'off'} · Lv.${role.level}`
      })
      return [`Inner Voices · ${(state.enabled ?? this.config.enabled) ? 'on' : 'off'}`, ...rows].join('\n')
    }
    if (!token && (action === 'on' || action === 'off' || action === 'reset')) {
      await this.store.change(sessionId, current => action === 'reset' ? emptyState() : { ...current, enabled: action === 'on' })
      return 'Inner Voices · ' + action
    }
    const id = token && this.resolveVoice(token)
    if (!id || extra.length || !['enable', 'disable', 'level'].includes(action)
      || (action === 'level' ? !/^(?:[0-9]|10)$/.test(value ?? '') : value !== undefined)) return '无效的角色或参数。用 /voices help 查看用法。'
    const change = action === 'level' ? { level: Number(value) } : { enabled: action === 'enable' }
    await this.store.change(sessionId, current => ({
      ...current, voices: { ...current.voices, [id]: { ...current.voices[id], ...change } },
    }))
    return `${id} · ${action === 'level' ? 'Lv.' + value : action === 'enable' ? 'on' : 'off'}`
  }
}
