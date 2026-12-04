import assert from 'node:assert/strict'
import { test } from 'node:test'
import { modelFor, recentContext } from '../src/adapters/dsh/model.ts'
import { ModelOutputLimitError } from '../src/core/model.ts'

test('bounded context ends at the triggering human message and excludes hidden blocks', () => {
  const msg = (id, role, kind, text) => ({ id, role, source: { kind }, content: [{ type: 'text', text }] })
  const answer = msg('2', 'assistant', 'model', 'Prior reply')
  answer.content.push({ type: 'reasoning', text: 'private reasoning' })
  const messages = [
    msg('s', 'system', 'system-prompt', 'instructions'),
    msg('1', 'user', 'user', 'Earlier human'), answer,
    msg('t', 'tool', 'tool', 'tool payload'),
    msg('n', 'user', 'runtime-context', 'runtime secrets'),
    msg('3', 'user', 'user', 'Current question'), msg('4', 'user', 'user', 'Later question'),
  ]
  assert.equal(recentContext({ deriveMessages: () => messages }, '3'), 'user: Earlier human\nassistant: Prior reply')
})

test('auxiliary provider sends no tools, full log or persistent message source', async () => {
  let options
  const llm = { async prepareCall(config) {
    return { config, async *stream(received) {
      options = received
      yield { type: 'block-end', index: 0, block: { type: 'text', text: '{"candidates":[]}' } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    } }
  } }
  const model = modelFor({ llm }, { provider: 'configured', model: 'selected' })
  const signal = new AbortController().signal
  assert.equal(await model({ stage: 'route', input: 'input', system: 'system', signal, maxTokens: 200 }), '{"candidates":[]}')
  assert.equal(options.provider, 'configured')
  assert.equal(options.purpose, 'inner-voices-route')
  assert.equal(options.signal, signal)
  assert.equal(Object.hasOwn(options, 'tools'), false)
  assert.equal(Object.hasOwn(options, 'sessionId'), false)
  assert.deepEqual(options.messages, [{ role: 'user', content: [{ type: 'text', text: 'input' }] }])
})

test('interrupted or truncated model output never becomes a voice', async () => {
  const model = modelFor({ llm: { async prepareCall(config) {
    return { config, async *stream() {
      yield { type: 'block-end', index: 0, block: { type: 'text', text: 'partial answer' } }
    } }
  } } }, { provider: 'p', model: 'm' })
  await assert.rejects(model({ stage: 'generate', input: '', system: '', signal: new AbortController().signal, maxTokens: 64 }), /model_incomplete/)
})

test('provider max-tokens discards both reasoning and partial text', async () => {
  const model = modelFor({ llm: { async prepareCall(config) {
    return { config, async *stream() {
      yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: 'private reasoning' } }
      yield { type: 'block-end', index: 1, block: { type: 'text', text: 'partial answer' } }
      yield { type: 'finish', reason: { kind: 'max-tokens' } }
    } }
  } } }, { provider: 'p', model: 'm' })
  await assert.rejects(model({ stage: 'route', input: '', system: '', signal: new AbortController().signal, maxTokens: 500 }), ModelOutputLimitError)
})
