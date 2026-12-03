import type { Context } from '@deepseek-ai/cordis'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { isVoiceMessage, type VoiceMessage } from '../../message.js'
import { emptyState, type SessionState } from '../../core/state.js'

const count = z.number().int().nonnegative()
const settings = z.object({
  enabled: z.boolean().optional(), level: count.max(10).optional(), count: count.optional(),
  lastTurn: count.optional(), lastActivatedAt: count.optional(),
})
const event = z.object({
  calls: count.max(2), turnId: z.string(),
  messages: z.array(z.custom<VoiceMessage>(isVoiceMessage)).max(2),
})
export const sessionRecord = z.object({
  schemaVersion: z.literal(1), enabled: z.boolean().optional(),
  voices: z.record(z.string(), settings),
  events: z.record(z.string().regex(/^\d+$/), event),
}).catch(() => emptyState())

const spec = defineDomain({
  name: 'inner_voices', version: 1, layout: 'per-record',
  tables: { sessions: domainTable<string, SessionState>(sessionRecord) },
})

/** DSH serializes durable writes. The per-session chain includes the read, including a session's first write. */
export async function openVoiceStore(ctx: Context) {
  const domain = await ctx.storageDomain.open(spec)
  const table = domain.table('sessions')
  const pending = new Map<string, Promise<void>>()
  let closed = false
  const read = (id: string): SessionState => table.get(id) ?? emptyState()
  return {
    read,
    async change(id: string, transform: (state: SessionState) => SessionState, signal?: AbortSignal) {
      if (closed) throw new Error('voice-store-closed')
      const write = (pending.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
        signal?.throwIfAborted()
        const previous = table.get(id)
        const current = previous ?? emptyState()
        const next = transform(current)
        if (next === current) return
        await table.put(id, next)
        // Cancellation may arrive during the durability acknowledgement.
        // Restore the prior record before releasing this session's write queue.
        if (signal?.aborted) {
          if (previous) await table.put(id, previous)
          else await table.delete(id)
          signal.throwIfAborted()
        }
      })
      pending.set(id, write)
      try { await write }
      finally { if (pending.get(id) === write) pending.delete(id) }
    },
    async close() {
      closed = true
      await Promise.allSettled(pending.values())
      await domain.close()
    },
  }
}
