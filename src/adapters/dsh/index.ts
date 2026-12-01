import type { Context } from '@deepseek-ai/cordis'
import { resolveConfig } from '../../core/config.js'
import { VoicesEngine } from '../../core/engine.js'
import { connect } from './runtime.js'
import { openVoiceStore } from './store.js'

export { Config } from '../../core/config.js'
export const name = 'inner-voices'
export const inject = ['sessions', 'agents', 'connection', 'commands', 'llm', 'storageDomain']

export async function apply(ctx: Context, input?: unknown): Promise<void> {
  const config = resolveConfig(input)
  let store: Awaited<ReturnType<typeof openVoiceStore>>
  try {
    store = await openVoiceStore(ctx)
  } catch {
    ctx.logger.warn('inner_voices.storage_unavailable')
    return
  }
  const engine = new VoicesEngine(config, store, Math.random, (event, fields) => {
    if (event === 'invalid-persona') ctx.logger.warn('inner_voices.invalid-persona', fields)
    else if (config.debug.enabled) ctx.logger.info('inner_voices.' + event, fields)
  })
  try {
    connect(ctx, config, engine, store.close)
  } catch (error) {
    await store.close()
    throw error
  }
}
