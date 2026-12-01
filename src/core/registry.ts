import { z } from 'zod'
import logic from '../../personas/logic.json' with { type: 'json' }
import intuition from '../../personas/intuition.json' with { type: 'json' }
import ambition from '../../personas/ambition.json' with { type: 'json' }
import vigilance from '../../personas/vigilance.json' with { type: 'json' }
import empathy from '../../personas/empathy.json' with { type: 'json' }
import volition from '../../personas/volition.json' with { type: 'json' }

const defaults = [logic, intuition, ambition, vigilance, empathy, volition]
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
  visual: z.object({ color: z.string().regex(/^#[0-9a-f]{6}$/i), portrait: id }),
})

export type Persona = z.output<typeof personaSchema>

export function buildRegistry(extra: unknown[] = [], onInvalid?: (index: number) => void): Map<string, Persona> {
  const registry = new Map<string, Persona>()
  for (const raw of defaults) {
    const persona = personaSchema.parse(raw)
    registry.set(persona.id, persona)
  }
  for (const [index, raw] of extra.entries()) {
    const parsed = personaSchema.safeParse(raw)
    if (!parsed.success || registry.has(parsed.data.id)) {
      onInvalid?.(index)
      continue
    }
    registry.set(parsed.data.id, parsed.data)
  }
  return registry
}
