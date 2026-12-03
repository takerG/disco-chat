import test from 'node:test'
import assert from 'node:assert/strict'
import { openVoiceStore, sessionRecord } from '../src/adapters/dsh/store.ts'
import { emptyState } from '../src/core/state.ts'

test('a damaged record restores clean session defaults', () => {
  for (const record of [null, { schemaVersion: 55 }, { ...emptyState(), events: { '1': { messages: [false] } } }]) {
    assert.deepEqual(sessionRecord.parse(record), emptyState())
  }
})

test('abort during the first durable write rolls back before subsequent changes, even after a failed write', async () => {
  const rows = new Map()
  const pushed = Promise.withResolvers()
  const ack = Promise.withResolvers()
  let hold = true
  let fail = false
  const table = {
    get: key => rows.get(key),
    delete: async key => rows.delete(key),
    put: async (key, state) => {
      if (fail) { fail = false; throw Error('unavailable') }
      if (hold) { hold = false; pushed.resolve(); await ack.promise }
      rows.set(key, state)
    },
  }
  const store = await openVoiceStore({ storageDomain: { open: async () => ({ table: () => table, close() {} }) } })
  const controller = new AbortController()
  const writing = store.change('x', s => ({ ...s, enabled: false }), controller.signal)
  await pushed.promise
  controller.abort()
  const next = store.change('x', current => {
    assert.deepEqual(current, emptyState())
    return { ...current, enabled: true }
  })
  ack.resolve()
  await assert.rejects(writing, {name:'AbortError'})
  await next
  fail = true
  await assert.rejects(store.change('x', s => ({ ...s, enabled: false })))
  assert.equal(store.read('x').enabled, true)
  await store.change('x', s => ({ ...s, enabled: false }))
  assert.equal(store.read('x').enabled, false)
  await store.close()
  await assert.rejects(store.change('x', s => s))
})

test('unavailable DSH storage leaves the host running without resurrecting default permissions', async () => {
  const { apply } = await import('../src/adapters/dsh/index.ts')
  const warnings = []
  await apply({
    storageDomain: { async open() { throw new Error('database offline') } },
    logger: { warn(message) { warnings.push(message) } },
  })
  assert.deepEqual(warnings, ['inner_voices.storage_unavailable'])
})
