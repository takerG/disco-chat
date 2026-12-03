import { z } from 'zod'
import { personaPortrait } from './portraits.js'
import logic from '../../personas/logic.json' with { type: 'json' }
import intuition from '../../personas/intuition.json' with { type: 'json' }
import ambition from '../../personas/ambition.json' with { type: 'json' }
import vigilance from '../../personas/vigilance.json' with { type: 'json' }
import empathy from '../../personas/empathy.json' with { type: 'json' }
import volition from '../../personas/volition.json' with { type: 'json' }
import skills from '../../personas/skills.json' with { type: 'json' }

const defaults = [logic, intuition, ambition, vigilance, empathy, volition, ...skills]
export const skillGroupLabels = {
  Intellect: '智力',
  Psyche: '精神',
  Physique: '体格',
  Motorics: '身手',
} as const

// The early MVP used six generic Chinese names. Their durable IDs still own
// the saved levels, portraits, cooldowns and history; aliases affect input only.
const legacyNames = new Map([
  ['逻辑', 'logic'], ['直觉', 'intuition'], ['野心', 'ambition'],
  ['警觉', 'vigilance'], ['共情', 'empathy'], ['意志', 'volition'],
])
const id = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/).refine(s => s !== 'constructor' && s !== 'prototype')
const label = z.string().trim().min(1).max(64)
const phrases = z.array(z.string().trim().min(1).max(240)).max(16)
const personaSchema = z.object({
  id,
  name: label,
  displayName: label,
  category: label,
  description: z.string().trim().min(1).max(500),
  personaPrompt: z.string().trim().min(1).max(1500),
  strengths: phrases,
  biases: phrases,
  activationHints: phrases,
  conflictsWith: z.array(id).max(16),
  defaultLevel: z.number().int().min(0).max(10),
  defaultThreshold: z.number().min(0).max(1),
  visual: z.object({ color: z.string().regex(/^#[0-9a-f]{6}$/i), portrait: id.optional() }),
}).transform(persona => ({
  ...persona, visual: { ...persona.visual, portrait: personaPortrait(persona) },
}))

export type Persona = z.output<typeof personaSchema>

function normalizeEnglish(input: string): string {
  return input.trim().toLowerCase().replace(/[\s/_-]+/g, '-')
}

/** Resolve durable IDs, the precise Chinese skill names and their human-readable English names. */
export function resolveVoiceId(registry: ReadonlyMap<string, Persona>, token: string): string | undefined {
  const label = token.trim()
  const normalized = normalizeEnglish(label)
  if (registry.has(normalized)) return normalized
  const alias = legacyNames.get(label)
  if (alias && registry.has(alias)) return alias
  for (const voice of registry.values()) {
    if (label === voice.displayName || normalized === normalizeEnglish(voice.name)) return voice.id
  }
  return undefined
}

export function buildRegistry(extra: unknown[] = [], onInvalid?: (index: number) => void): Map<string, Persona> {
  const registry = new Map<string, Persona>()
  for (const raw of defaults) {
    const persona = personaSchema.parse(raw)
    registry.set(persona.id, persona)
  }
  for (const [index, raw] of extra.entries()) {
    const parsed = personaSchema.safeParse(raw)
    if (!parsed.success || resolveVoiceId(registry, parsed.data.id) !== undefined) {
      onInvalid?.(index)
      continue
    }
    registry.set(parsed.data.id, parsed.data)
  }
  return registry
}
