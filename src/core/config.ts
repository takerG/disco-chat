import { z } from 'zod'

const fraction = z.number().min(0).max(1)
const level = z.number().int().min(0).max(10)
const voiceId = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)
const checks = z.strictObject({
  passiveEnabled: z.boolean().default(true),
  activeEnabled: z.boolean().default(true),
  dynamicVoices: z.boolean().default(true),
  minimumRelevance: fraction.default(0.6),
  activationThreshold: fraction.optional(),
  maxVoicesPerEvent: z.number().int().min(0).max(2).default(2),
  maxVoicesPerTurn: z.number().int().min(0).max(3).default(3),
  cooldownTurns: z.number().int().min(0).max(50).default(2),
  randomNoise: z.number().min(0).max(0.05).default(0.05),
})
const generation = z.strictObject({
  maxOutputTokens: z.number().int().min(64).max(2000).default(1600),
  timeoutMs: z.number().int().min(100).max(60000).default(45000),
  maxExtraCallsPerTurn: z.number().int().min(0).max(2).default(2),
})

/** Also consumed by the Cordis profile loader. Each malformed persona is handled by the registry. */
export const Config = z.strictObject({
  enabled: z.boolean().default(true),
  mainReplyStyle: z.boolean().default(true),
  locale: z.enum(['auto', 'zh', 'en']).default('auto'),
  checks: checks.prefault({}),
  generation: generation.prefault({}),
  triggers: z.strictObject({ userMessage: z.boolean().default(true) }).prefault({}),
  voices: z.record(voiceId, z.strictObject({
    enabled: z.boolean().optional(),
    level: level.optional(),
    threshold: fraction.optional(),
  })).default({}),
  personas: z.array(z.unknown()).max(32).default([]),
  appearance: z.strictObject({
    showPortrait: z.boolean().default(true),
    showCheckResult: z.boolean().default(true),
    showScore: z.boolean().default(false),
    compactMode: z.boolean().default(false),
  }).prefault({}),
  debug: z.strictObject({ enabled: z.boolean().default(false) }).prefault({}),
}).prefault({})

export type VoicesConfig = z.output<typeof Config>
export function resolveConfig(input?: unknown): VoicesConfig {
  return Config.parse(input)
}
