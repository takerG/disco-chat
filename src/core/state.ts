import type { VoiceMessage } from '../message.js'

export interface VoiceSettings {
  enabled?: boolean
  level?: number
  lastTurn?: number
  count?: number
  lastActivatedAt?: number
}

export interface EventRecord {
  turnId: string
  calls: number
  messages: VoiceMessage[]
}

export interface SessionState {
  schemaVersion: 1
  enabled?: boolean
  voices: Record<string, VoiceSettings>
  events: Record<string, EventRecord>
}

export function emptyState(): SessionState {
  return { schemaVersion: 1, voices: {}, events: {} }
}

export interface VoiceStore {
  read(session: string): SessionState
  /** Run at this session's write-queue head. Returning the same object is a read-only decision. */
  change(session: string, transform: (current: SessionState) => SessionState, signal?: AbortSignal): Promise<void>
}
