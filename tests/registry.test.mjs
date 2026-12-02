import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { buildRegistry, resolveVoiceId, skillGroupLabels } from '../src/core/registry.ts'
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

test('six legacy IDs retain distinct portraits and the other skills have unique legible monograms', async () => {
  const registry = buildRegistry()
  const illustrated = new Set(['logic', 'intuition', 'ambition', 'vigilance', 'empathy', 'volition'])
  const monograms = new Set()
  const imageSources = new Set()
  for (const voice of registry.values()) {
    const message = { ...testMessage, voiceId: voice.id, visual: { ...voice.visual, name: voice.name, displayName: voice.displayName } }
    const article = card({ message })
    assert.equal(article.props['aria-label'], voice.name + ' · ' + voice.displayName)
    assert.equal(article.props.style.borderInlineStart, '3px solid ' + voice.visual.color)
    const portrait = article.props.children[0]
    if (!illustrated.has(voice.id)) {
      assert.equal(portrait.type, 'span')
      assert.equal(portrait.props.children, voice.displayName.slice(0, 2))
      monograms.add(portrait.props.children)
      continue
    }
    assert.equal(portrait.type, 'img')
    const jpeg = await readFile(new URL('../assets/portraits/' + voice.id + '.jpg', import.meta.url))
    assert.equal(portrait.props.src, 'data:image/jpeg;base64,' + jpeg.toString('base64'))
    imageSources.add(portrait.props.src)
  }
  assert.equal(imageSources.size, 6)
  assert.equal(monograms.size, 18)
})


test('each of the four source categories contains its exact six Chinese skill names', () => {
  const registry = buildRegistry()
  const groups = {
    Intellect: ['逻辑思维', '博学多闻', '能说会道', '故弄玄虚', '标新立异', '见微知著'],
    Psyche: ['平心定气', '内陆帝国', '通情达理', '争强好胜', '同舟共济', '循循善诱'],
    Physique: ['钢筋铁骨', '坚忍不拔', '强身健体', '食髓知味', '天人感应', '疑神疑鬼'],
    Motorics: ['眼明手巧', '五感发达', '反应速度', '鬼祟玲珑', '能工巧匠', '从容自若'],
  }
  assert.deepEqual(Object.values(skillGroupLabels), ['智力', '精神', '体格', '身手'])
  assert.equal(registry.size, 24)
  for (const [category, names] of Object.entries(groups)) {
    const observed = [...registry.values()].filter(role => role.category === category).map(role => role.displayName)
    assert.deepEqual(new Set(observed), new Set(names))
  }
  for (const role of registry.values()) {
    assert.equal(resolveVoiceId(registry, role.displayName), role.id)
    assert.equal(resolveVoiceId(registry, role.name), role.id)
    assert.equal(resolveVoiceId(registry, role.id), role.id)
    assert.ok(role.conflictsWith.every(other => registry.has(other)))
    assert.ok(role.activationHints.length && role.biases.length && role.personaPrompt.trim())
  }
})

test('new names, canonical English spellings and old user aliases resolve to one durable identity', () => {
  const registry = buildRegistry()
  for (const [alias, expected] of [
    ['INLAND_EMPIRE', 'intuition'], ['  inland-empire  ', 'intuition'], ['野心', 'ambition'],
    ['Authority', 'ambition'], ['疑神疑鬼', 'vigilance'], ['Half Light', 'vigilance'],
    ['Hand/Eye Coordination', 'hand-eye-coordination'], ['食髓知味', 'electrochemistry'],
  ]) assert.equal(resolveVoiceId(registry, alias), expected)
  assert.equal(resolveVoiceId(registry, '逻辑呀'), undefined)
  const conflicting = { ...registry.get('logic'), id: 'authority' }
  const existing = buildRegistry([conflicting])
  assert.equal(existing.has('authority'), false)
  assert.equal(resolveVoiceId(existing, 'authority'), 'ambition')
})

test('an ephemeral speaker is visible beside the parent skill, with historical snapshots kept intact', () => {
  const role = buildRegistry().get('intuition')
  const message = { ...testMessage, voiceId: role.id, visual: { ...role.visual, name: role.name, displayName: role.displayName },
    guest: { name: '过期车票', anchor: '车票' } }
  const view = card({ message })
  assert.equal(view.props['aria-label'], '过期车票 · 内陆帝国')
  assert.equal(view.props.children[1].props.children[0].props.children[0].props.children, '过期车票 · 内陆帝国')
  assert.equal(view.props['data-inner-voice'], 'intuition')
  const historical = { ...testMessage, visual: { name: 'Logic', displayName: '逻辑', color: '#638EBD' } }
  assert.equal(card({ message: historical }).props['aria-label'], 'Logic · 逻辑')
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
  assert.equal(registry.size, 25)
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
