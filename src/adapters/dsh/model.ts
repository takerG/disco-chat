import type { Context } from '@deepseek-ai/cordis'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'
import { BlockAssembler, type ContentBlock, type FinishReason } from '@deepseek-ai/dsh-llm'
import type { Session } from '@deepseek-ai/dsh-session'
import { ModelOutputLimitError, type VoiceModel } from '../../core/model.js'

declare module '@deepseek-ai/dsh-llm/types' {
  interface LlmRequestPurposeMap {
    'inner-voices-route': true
    'inner-voices-generate': true
  }
}

export function textContent(blocks: readonly ContentBlock[], limit: number): string {
  let text = ''
  for (const block of blocks) {
    if (block.type !== 'text') continue
    text += block.text.slice(0, limit - text.length)
    if (text.length === limit) break
  }
  return text.trim()
}

/** Include recent public speech only. Source metadata, system prompts, reasoning and tools stay with DSH. */
export function recentContext(session: Session, excludeId?: string): string {
  const history = session.deriveMessages()
  const end = excludeId === undefined ? history.length : history.findLastIndex(msg => msg.id === excludeId)
  const lines: string[] = []
  for (let i = end - 1; i >= 0 && lines.length < 6; i--) {
    const msg = history[i]
    if (msg.role !== 'assistant' && !(msg.role === 'user' && msg.source.kind === 'user')) continue
    const text = textContent(msg.content, 600)
    if (text) lines.push(msg.role + ': ' + text)
  }
  return lines.reverse().join('\n')
}

export function modelFor(ctx: Context, selection?: Readonly<ModelSelection>): VoiceModel {
  return async ({ stage, system, input, maxTokens, signal }) => {
    if (!selection) throw new Error('model_route_unavailable')
    signal.throwIfAborted()
    const call = await ctx.llm.prepareCall({
      provider: selection.provider, model: selection.model, maxTokens,
    }, signal, (controls, model) => {
      const effort = model.reasoning?.efforts[0]?.id
      return effort ? { ...controls, reasoningEffort: effort } : controls
    })
    const chunks = call.stream({
      // A real sessionId can opt auxiliary DeepSeek calls into DSH session-log upload.
      ...call.config,
      purpose: stage === 'route' ? 'inner-voices-route' : 'inner-voices-generate',
      system, messages: [{ role: 'user', content: [{ type: 'text', text: input }] }], signal,
    })
    const assembler = new BlockAssembler()
    let finish: FinishReason['kind'] | undefined
    for await (const chunk of chunks) {
      signal.throwIfAborted()
      if (chunk.type === 'finish') finish = chunk.reason.kind
      assembler.push(chunk)
    }
    signal.throwIfAborted()
    const blocks = assembler.blocks()
    if (finish === 'max-tokens') throw new ModelOutputLimitError('model_max_tokens')
    if (finish !== 'stop' || blocks.some(block => block.type === 'tool-call')) throw new Error('model_incomplete')
    return textContent(blocks, 16_384)
  }
}
