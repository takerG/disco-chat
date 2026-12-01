import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { buildRegistry } from '../src/core/registry.ts'
import { isVoiceMessage } from '../src/message.ts'

const testMessage = {
  schemaVersion: 1, source: 'inner-voices', sessionId: 'test', id: 'test/12/logic', triggerEventId: '12',
  voiceId: 'logic', content: '<p>This is plain text.</p>', createdAt: 42,
  check: { type: 'active', score: 0.78, success: true },
}

let card
const require = createRequire(import.meta.url)
const client = await readFile(new URL('../dist/client.js', import.meta.url), 'utf8')
runInNewContext(client, { window: { __ModuleLoader__: { load(module) { card = module.factory(require).VoiceCard } } } })

test('all six definitions ship distinct original portraits, names and colors', async () => {
  const registry = buildRegistry()
  assert.deepEqual([...registry.keys()], ['logic', 'intuition', 'ambition', 'vigilance', 'empathy', 'volition'])
  const imageSources = new Set()
  for (const voice of registry.values()) {
    const message = { ...testMessage, voiceId: voice.id, visual: { ...voice.visual, name: voice.name, displayName: voice.displayName } }
    const article = card({ message })
    assert.equal(article.props['aria-label'], voice.name + ' · ' + voice.displayName)
    assert.equal(article.props.style.borderInlineStart, '3px solid ' + voice.visual.color)
    const portrait = article.props.children[0]
    assert.equal(portrait.type, 'img')
    const jpeg = await readFile(new URL('../assets/portraits/' + voice.id + '.jpg', import.meta.url))
    assert.equal(portrait.props.src, 'data:image/jpeg;base64,' + jpeg.toString('base64'))
    imageSources.add(portrait.props.src)
  }
  assert.equal(imageSources.size, 6)
})

test('malformed, duplicate and reserved custom roles are skipped independently', () => {
  const original = buildRegistry().get('logic')
  const custom = { ...original, id: 'skeptic', ignoredField: 'ignored' }
  const skipped = []
  const registry = buildRegistry([
    { ...original, defaultLevel: -1 }, { ...original, id: 'constructor' }, { ...original, id: 'prototype' },
    { ...original, id: '__proto__' }, { ...original, defaultThreshold: 1.01 }, original, custom, custom,
    { ...original, id: 'missing-portrait', visual: { color: '#7f9aa6', portrait: 'https://example.org/p.png' } },
  ], index => skipped.push(index))
  assert.deepEqual(skipped, [0, 1, 2, 3, 4, 5, 7, 8])
  assert.equal(registry.size, 7)
  assert.equal(registry.get('skeptic').ignoredField, undefined)
  registry.get('skeptic').biases.push('new')
  assert.notDeepEqual(registry.get('skeptic').biases, original.biases)
  registry.get('logic').name = 'Changed'
  assert.equal(buildRegistry().get('logic').name, 'Logic')
})

test('serialized card validates shape and renders content as text; appearance is per message', () => {
  const message = { ...testMessage, locale: 'en', appearance: { showScore: true } }
  assert.equal(isVoiceMessage(message), true)
  assert.equal(isVoiceMessage({ ...message, check: { ...message.check, score: '0.5' } }), false)
  assert.equal(isVoiceMessage({ ...message, appearance: { showScore: 'no' } }), false)
  const article = card({ message })
  const [heading, paragraph] = article.props.children[1].props.children
  assert.equal(heading.props.children[1].props.children, 'Active check · Success · 0.78')
  assert.equal(paragraph.props.children, message.content)
  assert.equal(paragraph.props.dangerouslySetInnerHTML, undefined)
  const hidden = card({ message: { ...message, appearance: { showPortrait: false, showCheckResult: false, compactMode: true } } })
  assert.equal(hidden.props.children[0], null)
  assert.equal(hidden.props.children[1].props.children[0].props.children[1], null)
})

test('only successful resets invalidate earlier cards across appends, history pages, and detach', async () => {
  const { resetWatermark } = await import('../src/renderer/reset.ts')
  const entries = []
  let change = { kind: 'replace', entries }
  const subscriptions = new Set()
  const events = {
    getSnapshot: () => ({ entries, change }),
    subscribe(listener) { subscriptions.add(listener); return () => subscriptions.delete(listener) },
  }
  const source = resetWatermark(events)
  const revisions = []
  const stop = source.subscribe(() => revisions.push(source.getSnapshot()))
  const again = source.subscribe(() => {})
  assert.equal(subscriptions.size, 1)
  const run = (seq, id, args) => ({ type: 'command/run', seq, data: { name: 'voices', args, commandId: id } })
  const done = (seq, id, kind) => ({ type: 'command/done', seq, data: { kind, commandId: id } })
  function append(event) {
    const entry = { type: 'event', event }
    entries.push(entry)
    change = { kind: 'append', entries: [entry] }
    for (const update of subscriptions) update()
  }
  append(run(2, 'a', ' reset'))
  append(done(3, 'a', 'error'))
  append(run(4, 'b', ' status'))
  append(done(5, 'b', 'success'))
  assert.deepEqual(revisions, [])
  append(run(6, 'c', ' reset'))
  append(done(8, 'c', 'success'))
  assert.deepEqual(revisions, [6])
  stop()
  assert.equal(subscriptions.size, 1)
  again()
  assert.equal(subscriptions.size, 0)

  const olderRun = { type: 'event', event: run(20, 'd', ' reset') }
  entries.splice(0, entries.length, { type: 'event', event: done(21, 'd', 'success') })
  const stopAfterRestore = source.subscribe(() => revisions.push(source.getSnapshot()))
  entries.unshift(olderRun)
  change = { kind: 'prepend', entries: [olderRun] }
  for (const update of subscriptions) update()
  assert.equal(source.getSnapshot(), 20)
  stopAfterRestore()
  assert.equal(subscriptions.size, 0)
})
