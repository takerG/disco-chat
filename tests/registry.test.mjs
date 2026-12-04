import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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

const legacyPortraits = {
  ambition: '84976c60b888e1e6f3353c8306bf6d461dcb8cec46e7587962c3535ae64aba91',
  empathy: '64fafc9ff5c69d4605f44572c684b02cdcdd28f348c3741b8c2bb59ea0d75726',
  intuition: 'a08afa8f80cc91970938bb92888f2af081378635abac59d7670886acedc9499e',
  logic: 'b40c3aa9256638a5fea10f8c725c0e23db032c6a3195f168470f348e3dee0787',
  vigilance: '3021a73242d541634538cd798c22ad898e213353457a478610aad934a3219044',
  volition: '9a3d694214db9ce65de16d8aa7983bd5da87cb957429cc50586befb4849eff59',
}
const objectNames = {
  badge: '工牌', key: '钥匙', letter: '信封', fridge: '冰箱', clock: '闹钟',
  phone: '手机', clothing: '围巾', transit: '车票', light: '台灯',
}
async function assertImage(article, key) {
  const img = article.props.children[0]
  assert.equal(img.type, 'img', key)
  const bytes = await readFile(new URL('../assets/portraits/' + key + '.jpg', import.meta.url))
  assert.equal(bytes.readUInt16BE(0), 0xffd8, key + ' must contain a JPEG')
  assert.equal(img.props.src, 'data:image/jpeg;base64,' + bytes.toString('base64'), key)
  return createHash('sha256').update(bytes).digest('hex')
}

test('24 skills and nine objects render distinct embedded JPEGs and preserve the six original images', async () => {
  const hashes = new Set()
  for (const voice of buildRegistry().values()) {
    const message = { ...testMessage, voiceId: voice.id, visual: { ...voice.visual, name: voice.name, displayName: voice.displayName } }
    const article = card({ message })
    assert.equal(article.props['aria-label'], voice.name + ' · ' + voice.displayName)
    assert.equal(article.props.style.borderInlineStart, '3px solid ' + voice.visual.color)
    const hash = await assertImage(article, voice.id)
    if (legacyPortraits[voice.id]) assert.equal(hash, legacyPortraits[voice.id], voice.id)
    hashes.add(hash)
  }
  for (const [object, name] of Object.entries(objectNames)) {
    const guest = { name, anchor: '就在这儿' }
    const article = card({ message: { ...testMessage, guest } })
    hashes.add(await assertImage(article, 'object-' + object))
  }
  assert.equal(hashes.size, 33)
})

test('guest portraits prefer the named object, then the anchor, then their saved parent portrait', async () => {
  const parent = { ...testMessage, voiceId: 'intuition',
    visual: { name: 'Inland Empire', displayName: '内陆帝国', color: '#123456', portrait: 'endurance' } }
  for (const [name, anchor, expected] of [
    ['旧工牌', '冰箱上的工牌', 'object-badge'],
    ['夜班推销员', '冰箱又开口了', 'object-fridge'],
    ['无名客', '石头在说话', 'endurance'],
  ]) {
    const message = { ...parent, guest: { name, anchor } }
    const article = card({ message })
    await assertImage(article, expected)
    assert.equal(article.props['data-inner-voice'], 'intuition')
    assert.equal(article.props['aria-label'], name + ' · 内陆帝国')
    assert.equal(card({ message: { ...message, appearance: { showPortrait: false } } }).props.children[0], null)
  }
  const old = { ...testMessage, voiceId: 'endurance' }
  await assertImage(card({ message: old }), 'endurance')
  await assertImage(card({ message: { ...old, visual: { name: 'Old name', displayName: '旧名', color: '#123456', portrait: 'missing-image' } } }), 'endurance')
})

test('custom roles can explicitly select an object, infer a picture, or use their category default', () => {
  const original = buildRegistry().get('logic')
  const persona = { ...original, id: 'wanderer', name: 'Wayfarer', displayName: '夜班人',
    description: '照看那盏台灯', activationHints: ['深夜'], strengths: ['耐心'], category: 'Motorics' }
  const resolved = (fields, portrait) => buildRegistry([{ ...persona, ...fields, visual: { color: '#123456', portrait } }])
    .get('wanderer').visual.portrait
  assert.equal(resolved({}, 'object-key'), 'object-key')
  assert.equal(resolved({}, 'unknown-id'), 'object-light')
  assert.equal(resolved({ displayName: '钟表匠' }), 'object-clock')
  assert.equal(resolved({ description: '等候天亮' }), 'perception')
  assert.equal(resolved({ description: '等候天亮', category: 'Other' }), 'intuition')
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
