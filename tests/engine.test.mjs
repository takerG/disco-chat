import test from 'node:test'
import assert from 'node:assert/strict'
import { VoicesEngine } from '../src/core/engine.ts'
import { resolveConfig } from '../src/core/config.ts'
import { emptyState } from '../src/core/state.ts'

function fixture(options = {}) {
  const byId = new Map()
  const store = {
    read: id => byId.get(id) ?? emptyState(),
    async change(id, fn) { byId.set(id, fn(this.read(id))) },
  }
  const engine = new VoicesEngine(resolveConfig(options), store, () => 0.5)
  return { engine, store }
}
function input(fields = {}) {
  return { sessionId: 'a', seq: 10, turn: 1, turnId: '1', text: '这次系统重构应该验证什么？', context: '',
    signal: new AbortController().signal, ...fields }
}
function provider(candidates, calls = []) {
  return async request => {
    const data = JSON.parse(request.input)
    calls.push(request.stage)
    if (request.stage === 'route') return JSON.stringify({ candidates: candidates.map(item => typeof item === 'string'
      ? { voiceId: item, relevance: 1, importance: 1, reason: item } : item) })
    return JSON.stringify({ voices: data.roles.map(role => ({ voiceId: role.id, content: role.id + ' / ' + data.text })) })
  }
}
const candidate = (voiceId, relevance, reason) => ({ voiceId, relevance, importance: 1, reason })

test('greetings and disabled triggers spend no calls', async () => {
  const calls = []
  for (const text of ['Hello!', '你好', '谢谢。', '']) {
    assert.deepEqual(await fixture().engine.check(input({ text }), provider(['logic'], calls)), [])
  }
  await fixture({ triggers: { userMessage: false } }).engine.check(input(), provider(['logic'], calls))
  assert.deepEqual(calls, [])
})

for (const [scenario, picks] of [
  ['架构决策', ['logic', 'intuition']], ['不可逆操作', ['vigilance']],
  ['创新机会', ['intuition', 'ambition']], ['连续失败的挫折', ['volition', 'empathy']],
]) {
  test('batched check — ' + scenario, async () => {
    const calls = []
    const rows = await fixture().engine.check(input({ text: scenario }), provider(picks, calls))
    assert.deepEqual(rows.map(r => r.voiceId), picks)
    assert.ok(rows.every(r => r.visual.portrait && r.check.type === 'passive' && r.check.success))
    assert.deepEqual(calls, ['route', 'generate'])
  })
}

test('hard relevance floor, deduplication, ranking, event budget', async () => {
  const { engine } = fixture()
  const rows = await engine.check(input(), provider([candidate('logic', .59, 'low'),
    candidate('vigilance', .99, 'same'), candidate('empathy', .98, 'Same!'), candidate('intuition', 1, 'novel'),
    candidate('ambition', .95, 'another'), candidate('vigilance', 1, 'same'), candidate('absent', 1, 'foo')]))
  assert.deepEqual(rows.map(r => r.voiceId), ['intuition', 'vigilance'])
  const calls = []
  const none = await fixture().engine.check(input(), provider([candidate('logic', .65, 'below threshold')], calls))
  assert.deepEqual(none, [])
  assert.deepEqual(calls, ['route'])
})

test('an event is admitted once under concurrent delivery; other sessions have independent budgets', async () => {
  const { engine } = fixture()
  const calls = []
  const model = provider(['logic'], calls)
  const results = await Promise.all([engine.check(input(), model), engine.check(input(), model),
    engine.check(input({ sessionId: 'b' }), model)])
  assert.equal(results.flat().length, 2)
  assert.equal(calls.length, 4)
  await engine.check(input({ seq: 11, text: '第二个事件' }), model)
  assert.equal(calls.length, 4)
  assert.notEqual(engine.history('a', 10)[0].id, engine.history('b', 10)[0].id)
})

test('two intervening turns cool a passive voice; active requests bypass routing and cooldown', async () => {
  const { engine } = fixture()
  const model = provider(['logic'])
  assert.equal((await engine.check(input(), model)).length, 1)
  for (const turn of [2, 3]) {
    assert.deepEqual(await engine.check(input({ turn, turnId: String(turn), seq: turn + 20 }), model), [])
  }
  assert.equal((await engine.check(input({ turn: 4, turnId: '4', seq: 40, text: '新的架构约束' }), model)).length, 1)
  const calls = []
  const [active] = await engine.check(input({ seq: 41, turn: 4, turnId: 'cmd:41', text: '是否有反例？', voiceId: 'logic' }), provider([], calls))
  assert.equal(active.check.type, 'active')
  assert.deepEqual(calls, ['generate'])
})

test('each failing stage is silent and creates no partial message', async () => {
  const responses = [
    () => { throw new Error('offline') }, () => 'bad json', () => '{"candidates":[{"relevance":2}]}',
    req => req.stage === 'route' ? provider(['logic'])(req) : '{"voices":[{"voiceId":"logic","content":0}]}',
  ]
  for (const model of responses) {
    const { engine } = fixture()
    assert.deepEqual(await engine.check(input(), model), [])
    assert.deepEqual(engine.history('a', 10), [])
  }
})
test('timeout detaches an uncooperative model; external abort cannot publish stale output', async () => {
  const { engine } = fixture({ generation: { timeoutMs: 100 } })
  const late = Promise.withResolvers()
  assert.deepEqual(await engine.check(input(), () => late.promise), [])
  late.resolve('{"candidates":[]}')
  const controller = new AbortController()
  const generating = Promise.withResolvers()
  const pending = engine.check(input({ voiceId: 'logic', seq: 15, turnId: 'active', signal: controller.signal }),
    () => { generating.resolve(); return new Promise(() => {}) })
  await generating.promise
  controller.abort()
  assert.deepEqual(await pending, [])
  assert.deepEqual(engine.history('a', 15), [])
})

test('session commands isolate overrides; reset clears history and restores profile defaults', async () => {
  const { engine } = fixture()
  const model = provider(['logic'])
  await engine.check(input(), model)
  await Promise.all([engine.command('a', 'level logic 8'), engine.command('a', 'disable logic')])
  assert.match(await engine.command('a', 'status'), /logic.*off.*Lv.8/)
  assert.match(await engine.command('b', 'list'), /logic.*on.*Lv.5/)
  assert.deepEqual(await engine.check(input({ seq: 21, turnId: '21', voiceId: 'logic' }), model), [])
  await engine.command('a', 'off')
  assert.deepEqual(await engine.check(input({ seq: 22, turnId: '22' }), model), [])
  await engine.command('a', 'reset')
  assert.equal(engine.history('a', 10).length, 0)
  assert.match(await engine.command('a', 'status'), /logic.*on.*Lv.5/)
  assert.match(await engine.command('a', 'level logic 11'), /无效/)
})

test('profile threshold 0.70 overrides a custom persona default; per-role override takes precedence', async () => {
  const { buildRegistry } = await import('../src/core/registry.ts')
  const custom = { ...buildRegistry().get('logic'), id: 'custom', defaultThreshold: 0.99 }
  const opts = { personas: [custom] }
  const check = config => fixture(config).engine.check(input(), provider([candidate('custom', .85, 'a new angle')]))
  assert.equal((await check(opts)).length, 0)
  assert.equal((await check({ ...opts, checks: { activationThreshold: .7 } })).length, 1)
  assert.equal((await check({ ...opts, checks: { activationThreshold: .7 }, voices: { custom: { threshold: .95 } } })).length, 0)
})
