import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const root = new URL('../', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
const { apply } = await import(new URL(manifest.exports['.'], root))
const source = await readFile(new URL(manifest.exports['./client'], root), 'utf8')
let registration
runInNewContext(source, { window: { __ModuleLoader__: { load(module) { registration = module } } } })
const client = registration.factory(createRequire(import.meta.url))

test('independently packaged host and browser faces expose Cordis plugins', () => {
  assert.equal(typeof apply, 'function')
  assert.equal(registration.id, manifest.name)
  assert.equal(typeof client.apply, 'function')
  assert.equal(manifest.dsh.client.platform, 'web')
})

test('Chat anchor belongs to human messages or explicit voice checks', () => {
  const def = client.voiceDefinition
  const human = { type: 'user/message', seq: 43, data: { source: { kind: 'user' } }, surfaceOp: 'append' }
  assert.equal(def.match(human).id, '43')
  assert.equal(def.match({ ...human, data: { source: { kind: 'notice' } } }), null)
  assert.equal(def.match({ type: 'command/run', seq: 9, data: { name: 'voices', args: ' check logic' } }).id, '9')
  assert.equal(def.match({ type: 'command/run', seq: 9, data: { name: 'voices', args: ' status' } }), null)
  assert.equal(def.match({ type: 'assistant/message' }), null)
})
