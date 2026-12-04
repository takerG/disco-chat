import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import Commands from '@deepseek-ai/dsh-commands'
import { createUserMessage, markAgentLoopRequest } from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SystemPrompt, { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import { resolveConfig } from '../src/core/config.ts'
import { VoicesEngine } from '../src/core/engine.ts'
import { mainReplyStyle } from '../src/core/main-reply-style.ts'
import { emptyState } from '../src/core/state.ts'
import { connect } from '../src/adapters/dsh/runtime.ts'

test('main reply style composes with the host persona and follows the current primary session', async t => {
  const host = new Context()
  t.after(() => host.fiber.dispose())
  await host.plugin(Commands)
  await host.plugin(ctx => { new HostConnectionService(ctx, [], {}) })
  await host.plugin(SystemPrompt, { personaPrefix: 'Existing host persona.', personaSuffix: 'Required format.' })
  const prompts = host.systemPrompt
  const tool = { name: 'sample', description: 'test tool', parameters: { type: 'object' } }
  prompts.tools(() => ({ schemas: [tool] }))
  const step = { agent: { session: { id: 'main', header: {} } }, modelSelection: { provider: 'fixture', model: 'fixture' } }
  const baseline = await prompts.assemble(step)
  const rows = new Map()
  const store = {
    read(id) {
      if (id === 'unavailable') throw Error('voice store unavailable')
      return rows.get(id) ?? emptyState()
    },
    async change(id, update) { rows.set(id, update(this.read(id))) },
  }
  async function mount(config) {
    const engine = new VoicesEngine(config, store)
    const plugin = await host.plugin({
      inject: ['commands', 'connection'],
      apply(ctx) { connect(ctx, config, engine, async () => {}) },
    })
    return { engine, plugin }
  }

  const { engine, plugin } = await mount(resolveConfig())
  const styled = await prompts.assemble(step)
  assert.deepEqual(styled.tools, baseline.tools)
  assert.deepEqual(styled.contexts, baseline.contexts)
  assert.deepEqual(styled.variables, baseline.variables)
  assert.deepEqual(styled.sections.filter(section => section.text !== mainReplyStyle), baseline.sections)
  assert.equal(styled.sections.filter(section => section.text === mainReplyStyle).length, 1)
  const plain = renderPrompt(baseline)
  assert.equal(renderPrompt(await prompts.assemble()), plain)
  assert.equal(renderPrompt(await prompts.assemble({ agent: step.agent })), plain)
  assert.equal(renderPrompt(await prompts.assemble({
    ...step, agent: { session: { id: 'child', header: { origin: 'subagent' } } },
  })), plain)
  assert.equal(renderPrompt(await prompts.assemble({
    ...step, agent: { session: { id: 'unavailable', header: {} } },
  })), plain)
  await engine.command('main', 'off')
  assert.equal(renderPrompt(await prompts.assemble(step)), plain)
  assert.equal(renderPrompt(await prompts.assemble({
    ...step, agent: { session: { id: 'other', header: {} } },
  })), renderPrompt(styled))
  await engine.command('main', 'on')
  assert.equal(renderPrompt(await prompts.assemble(step)), renderPrompt(styled))

  const removeComplete = prompts.section({ name: 'custom-complete', order: 0, complete: true, text: 'Exact system text.' })
  assert.equal(renderPrompt(await prompts.assemble(step)), 'Exact system text.')
  removeComplete()
  await plugin.dispose()
  assert.deepEqual(await prompts.assemble(step), baseline)
  const disabledProfile = await mount(resolveConfig({ enabled: false }))
  await disabledProfile.engine.command('main', 'reset')
  assert.equal(renderPrompt(await prompts.assemble(step)), plain)
  await disabledProfile.engine.command('main', 'on')
  assert.equal(renderPrompt(await prompts.assemble(step)), renderPrompt(styled))
  await disabledProfile.plugin.dispose()
  await mount(resolveConfig({ mainReplyStyle: false }))
  assert.deepEqual(await prompts.assemble(step), baseline)
})

test('Cordis disposal aborts pending checks and removes the command, event hooks and owner-only history route', async t => {
  const host = new Context()
  t.after(() => host.fiber.dispose())
  await host.plugin(SessionStore)
  await host.plugin(Commands)
  // This test runs inside an already admitted Connection peer. Web E2E covers physical browser admission.
  await host.plugin(ctx => { new HostConnectionService(ctx, [], {}) })
  const entered = Promise.withResolvers()
  const signals = []
  let closed = 0
  const engine = {
    async check(input) {
      signals.push(input.signal)
      entered.resolve()
      await new Promise(resolve => input.signal.addEventListener('abort', resolve, { once: true }))
      return []
    },
    history() { return [] },
  }
  const plugin = await host.plugin({
    inject: ['sessions', 'commands', 'connection'],
    apply(ctx) { connect(ctx, resolveConfig(), engine, async () => { closed++ }) },
  })
  const session = host.sessions.create(SessionId('live-test'))
  const agent = { session, ctx: host, id: session.id }
  const http = host.connection.createSharedFetchHandler('/api')
  const url = 'http://localhost/api/inner-voices/messages?sessionId=live-test&seq=1'
  const read = peer => http.fetch(new Request(url), peer)
  assert.ok(host.commands.find(agent, 'voices'))
  assert.equal((await read({ principal: { kind: 'guest' } })).status, 403)
  session.append('turn/start', { turn: 1 })
  const controller = new AbortController()
  const step = () => host.waterfall('agent/pre-step', {
    agent, messages: [], turn: 1, step: 1, signal: controller.signal, modelSelection: { provider: 'fixture', model: 'fixture' },
  }, async () => ({ kind: 'enter', messages: [] }))
  const send = () => session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: 'Which infrastructure tradeoffs should we compare?' }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  await step()
  send()
  await entered.promise
  const inFlightRead = read(host.connection.browserPeer)
  await plugin.dispose()
  assert.equal(signals.length, 1)
  assert.equal(signals[0].aborted, true)
  assert.equal(closed, 1)
  assert.deepEqual(await (await inFlightRead).json(), [])
  assert.equal(host.commands.find(agent, 'voices'), undefined)
  assert.equal((await read(host.connection.browserPeer)).status, 404)
  await step()
  send()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(signals.length, 1)
})

test('only the current main stream waits for a passive check; a stalled store cannot hold it forever', async t => {
  const host = new Context()
  t.after(() => host.fiber.dispose())
  await host.plugin(SessionStore)
  await host.plugin(Commands)
  await host.plugin(ctx => { new HostConnectionService(ctx, [], {}) })
  const stalled = Promise.withResolvers()
  const engine = { check: () => stalled.promise, history: () => [] }
  await host.plugin({
    inject: ['sessions', 'commands', 'connection'],
    apply(ctx) { connect(ctx, resolveConfig({ generation: { timeoutMs: 100 } }), engine, async () => {}) },
  })
  const session = host.sessions.create(SessionId('ordered'))
  const agent = { session }
  const signal = new AbortController().signal
  const modelSelection = { provider: 'fixture', model: 'fixture' }
  session.append('turn/start', { turn: 1 })
  await host.waterfall('agent/pre-step', { agent, messages: [], turn: 1, step: 1, signal, modelSelection },
    async () => ({ kind: 'enter', messages: [] }))
  session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: 'Should we retry?' }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  const request = { ...modelSelection, sessionId: session.id, messages: [], signal }
  const observed = []
  async function read(options, label) {
    const stream = host.waterfall('llm/stream', options, async function* () { yield label })
    for await (const chunk of stream) observed.push(chunk)
  }
  try {
    const main = read(markAgentLoopRequest({ ...request }), 'main')
    const desktop = read({ ...request, toolHistory: session.toolHistory() }, 'desktop')
    await read({ ...request, purpose: 'session-title', toolHistory: session.toolHistory() }, 'auxiliary')
    await read({ ...request, signal: new AbortController().signal, toolHistory: session.toolHistory() }, 'different signal')
    await read(markAgentLoopRequest({ ...request, sessionId: SessionId('other') }), 'other')
    assert.deepEqual(observed, ['auxiliary', 'different signal', 'other'])
    await Promise.all([main, desktop])
    assert.deepEqual(observed.slice(-2).sort(), ['desktop', 'main'])
  } finally { stalled.resolve([]) }
})
