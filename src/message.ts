export interface GuestVoice {
  name: string
  /** Exact words from the trigger that gave this temporary voice its identity. */
  anchor: string
}

/** Complete, replayable, tool-free point of view produced by the plugin. */
export interface VoiceMessage {
  schemaVersion: 1
  id: string
  source: 'inner-voices'
  sessionId: string
  turnId?: string
  turn?: number
  voiceId: string
  guest?: GuestVoice
  triggerEventId: string
  check: {
    type: 'active' | 'passive'
    score?: number
    threshold?: number
    success: boolean
  }
  content: string
  createdAt: number
  locale?: 'auto' | 'zh' | 'en'
  visual?: {
    name: string
    displayName: string
    color: string
    /** Identifier of a bundled portrait. External network URLs are never loaded. */
    portrait?: string
  }
  appearance?: {
    showPortrait?: boolean
    showCheckResult?: boolean
    showScore?: boolean
    compactMode?: boolean
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isVoiceMessage(value: unknown): value is VoiceMessage {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.source !== 'inner-voices') return false
  const check = value.check
  const visual = value.visual
  const appearance = value.appearance
  return typeof value.id === 'string' && value.id.length > 0
    && typeof value.sessionId === 'string' && typeof value.triggerEventId === 'string'
    && typeof value.voiceId === 'string' && value.voiceId.length > 0
    && (value.guest === undefined || (isRecord(value.guest)
      && typeof value.guest.name === 'string' && value.guest.name.length > 0 && value.guest.name.length <= 32
      && typeof value.guest.anchor === 'string' && value.guest.anchor.length > 0 && value.guest.anchor.length <= 80))
    && typeof value.content === 'string' && value.content.trim().length > 0
    && (value.locale === undefined || value.locale === 'auto' || value.locale === 'zh' || value.locale === 'en')
    && typeof value.createdAt === 'number' && Number.isFinite(value.createdAt)
    && (value.turn === undefined || Number.isSafeInteger(value.turn))
    && (value.turnId === undefined || typeof value.turnId === 'string')
    && isRecord(check) && (check.type === 'active' || check.type === 'passive')
    && typeof check.success === 'boolean'
    && (check.score === undefined || (typeof check.score === 'number' && Number.isFinite(check.score)))
    && (check.threshold === undefined || (typeof check.threshold === 'number' && Number.isFinite(check.threshold)))
    && (visual === undefined || (isRecord(visual)
      && typeof visual.name === 'string' && typeof visual.displayName === 'string'
      && typeof visual.color === 'string' && /^#[0-9a-f]{6}$/i.test(visual.color)
      && (visual.portrait === undefined || typeof visual.portrait === 'string')))
    && (appearance === undefined || (isRecord(appearance)
      && ['showPortrait', 'showCheckResult', 'showScore', 'compactMode']
        .every(key => appearance[key] === undefined || typeof appearance[key] === 'boolean')))
}
