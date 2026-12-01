import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type { VoiceMessage } from '../../message.js'

type ReadMessages = (sessionId: string, seq: number) => Promise<readonly VoiceMessage[]> | readonly VoiceMessage[]

/** The DSH Connection authenticates the peer and restricts exact Fetch routes to the owner. */
export function registerHistory(ctx: Context, read: ReadMessages): void {
  ctx.connection.fetch.register({
    path: '/api/inner-voices/messages',
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      const params = new URL(request.url).searchParams
      const id = params.get('sessionId')
      const rawSeq = params.get('seq')
      const seq = Number(rawSeq)
      if (!id || !rawSeq || !/^\d+$/.test(rawSeq) || !Number.isSafeInteger(seq)) {
        return new Response(null, { status: 400 })
      }
      try {
        const messages = await read(id, seq)
        return Response.json(messages, { headers: { 'cache-control': 'no-store' } })
      } catch {
        return new Response(null, { status: 503 })
      }
    },
  })
}
