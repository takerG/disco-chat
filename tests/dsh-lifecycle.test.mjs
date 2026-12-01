import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import Commands from '@deepseek-ai/dsh-commands'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import { resolveConfig } from '../src/core/config.ts'
import { connect } from '../src/adapters/dsh/runtime.ts'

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
