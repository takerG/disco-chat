import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-commands/types'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ChatNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import { createElement as h, Fragment, useEffect, useState } from 'react'
import { isVoiceMessage, type VoiceMessage } from '../message.js'
import { VoiceCard } from './card.js'

export { VoiceCard } from './card.js'

const kind = 'inner-voices'

interface VoiceAnchor {
  seq: number
}

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    'inner-voices': VoiceAnchor
  }
}

export const voiceDefinition: ConversationNodeDefinition<VoiceAnchor> = {
  kind,
  target: 'chat',
  match(event) {
    const human = event.type === 'user/message' && event.surfaceOp === 'append'
      && event.data.source.kind === 'user'
    const active = event.type === 'command/run' && event.data.name === 'voices'
      && /^check(?:\s|$)/i.test((event.data.args ?? '').trimStart())
    return human || active ? { id: String(event.seq), role: 'start' } : null
  },
  start: (_context, match) => ({ seq: match.event.seq }),
  update: context => context.state,
  buildViewNode(context) {
    if (!context.start || !context.state) return null
    return {
      key: context.key, kind, id: context.id, target: 'chat',
      // The official goal command node uses a fractional seq to order siblings of one anchor.
      anchorSeq: context.state.seq + 0.1, location: context.start.location,
      groupTree: 'turn', visibility: 'visible', data: context.state,
    } satisfies ChatNode<'inner-voices'>
  },
}

interface VoiceAnchorProps {
  sessionId: string
  seq: number
}

function VoiceAnchorView({ sessionId, seq }: VoiceAnchorProps) {
  const [messages, setMessages] = useState<VoiceMessage[]>([])
  useEffect(() => {
    const request = new AbortController()
    const url = new URL('api/inner-voices/messages', document.baseURI)
    url.search = new URLSearchParams({ sessionId, seq: String(seq) }).toString()
    async function load() {
      try {
        const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: request.signal })
        if (!response.ok) return
        const rows: unknown = await response.json()
        if (request.signal.aborted || !Array.isArray(rows)) return
        setMessages(rows.filter(isVoiceMessage).filter(row => row.sessionId === sessionId))
      } catch {
        // The host's user and assistant rows stay available when this read fails or is cancelled.
      }
    }
    void load()
    return () => request.abort()
  }, [sessionId, seq])
  return h(Fragment, null, messages.map(message => h(VoiceCard, { key: message.id, message })))
}

function VoiceNode({ node, voiceSessionId }: PropsRuntime<'conversation.chat.node', 'inner-voices'> & { voiceSessionId: string }) {
  return h(VoiceAnchorView, { key: voiceSessionId + ':' + node.data.seq, sessionId: voiceSessionId, seq: node.data.seq })
}

export const inject = ['uiConversation', 'slots']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.uiConversation.events.register(voiceDefinition), 'inner-voices: timeline anchors')
  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node', key: kind,
    inject: (sessionId) => ({ voiceSessionId: String(sessionId) }),
  }, VoiceNode))
}
