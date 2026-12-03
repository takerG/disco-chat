import type { GuestVoice } from '../message.js'
import type { VoicesConfig } from './config.js'
import type { Candidate } from './model.js'
import type { Persona } from './registry.js'
import type { SessionState } from './state.js'

export interface Selection {
  voice: Persona
  score?: number
  threshold?: number
  perspective?: string
  guest?: GuestVoice
}
export function effectiveSettings(voice: Persona, state: SessionState, config: VoicesConfig) {
  const base = config.voices[voice.id]
  const override = state.voices[voice.id]
  return {
    enabled: override?.enabled ?? base?.enabled ?? true,
    level: override?.level ?? base?.level ?? voice.defaultLevel,
    threshold: base?.threshold ?? config.checks.activationThreshold ?? voice.defaultThreshold,
    lastTurn: override?.lastTurn,
  }
}
export function normalizeIdea(input: string): string {
  return input.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
}
export function quickSkip(input: string): boolean {
  const plain = normalizeIdea(input)
  return !plain || /^(hi|hello|hey|thanks|thankyou|ok|okay|bye|goodmorning|goodnight|你好呀?|您好|嗨|哈[啰喽]|谢谢你?|好的?|收到|再见|早上好|晚安)$/.test(plain)
}

export function selectVoices(candidates: Candidate[], voices: Map<string, Persona>, state: SessionState,
  config: VoicesConfig, turn: number, limit: number, random: () => number, triggerText = ''): Selection[] {
  const matches: Selection[] = []
  for (const candidate of candidates) {
    const voice = voices.get(candidate.voiceId)
    if (!voice || candidate.relevance < config.checks.minimumRelevance) continue
    const { enabled, level, threshold, lastTurn } = effectiveSettings(voice, state, config)
    if (!enabled || (lastTurn !== undefined && turn - lastTurn <= config.checks.cooldownTurns)) continue
    const noise = (Math.max(0, Math.min(1, random())) * 2 - 1) * config.checks.randomNoise
    const score = Math.min(1, Math.max(0, 0.65 * candidate.relevance + 0.20 * (level / 10) + 0.15 * candidate.importance + noise))
    if (score < threshold) continue
    const guest = candidate.guest
    const grounded = config.checks.dynamicVoices && guest && triggerText.includes(guest.anchor)
    matches.push({ voice, score, threshold, perspective: candidate.suggestedPerspective || candidate.reason,
      ...(grounded ? { guest } : {}) })
  }
  matches.sort((a, b) => b.score! - a.score!)
  const chosen: Selection[] = []
  const ideas = new Set<string>()
  for (const match of matches) {
    if (chosen.length >= limit) break
    const idea = normalizeIdea(match.perspective ?? '')
    if (ideas.has(idea) || chosen.some(item => item.voice.id === match.voice.id)) continue
    // At most one transient speaker borrows a skill per event.
    if (match.guest && chosen.some(role => role.guest)) delete match.guest
    chosen.push(match)
    ideas.add(idea)
  }
  return chosen
}
