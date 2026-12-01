import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const project = fileURLToPath(new URL('../../', import.meta.url))
const world = await mkdtemp(join(tmpdir(), 'inner-voices-web-'))
const cli = process.env.DSH_BIN || 'dsh'
const hostReply = 'The main assistant has completed its response.'
const provider = createServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const data = JSON.parse(Buffer.concat(chunks))
  const text = data.tools?.length ? hostReply : 'Architecture review'
  const events = [
    { type: 'message_start', message: { id: 'local-fixture', model: 'local-fixture', usage: { input_tokens: 3, output_tokens: 0 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 10 } },
    { type: 'message_stop' },
  ]
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  response.end(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''))
})

let child
let page
let browser
function waitForWeb(proc) {
  return new Promise((resolveReady, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error('DSH startup timed out')), 90000)
    const read = chunk => {
      output += chunk.toString()
      const match = /dsh web: (http:\/\/[^\s]+)/.exec(output)
      if (match) {
        clearTimeout(timer)
        resolveReady(match[1])
      }
    }
    proc.stdout.on('data', read)
    proc.stderr.on('data', read)
    proc.once('error', error => { clearTimeout(timer); reject(error) })
    proc.once('exit', code => {
      clearTimeout(timer)
      reject(new Error('DSH exited (' + code + '): ' + output.replace(/token=[^\s]+/g, '[redacted]').slice(-3500)))
    })
  })
}
try {
  await new Promise(resolveListen => provider.listen(0, '127.0.0.1', resolveListen))
  const env = {
    PATH: process.env.PATH, HOME: process.env.HOME,
    DSH_HOME: join(world, '.dsh'), DSH_AGENTS_HOME: join(world, '.agents'), DSH_TELEMETRY_DISABLED: '1',
    DEEPSEEK_API_KEY: 'local-test-only', DEEPSEEK_BASE_URL: 'http://127.0.0.1:' + provider.address().port,
  }
  const tarball = process.env.DSH_TARBALL || join(world, execFileSync('npm', ['pack', '--silent', '--pack-destination', world], { cwd: project, encoding: 'utf8' }).trim().split('\n').at(-1))
  execFileSync(cli, ['plugin', '--profile', 'web', 'add', resolve(tarball)], { env, cwd: world, timeout: 180000, stdio: 'pipe' })
  const overlay = join(world, 'workspace.json')
  await writeFile(overlay, JSON.stringify([{ id: 'workspace-controller', config: { documentsDirectory: join(world, 'Documents') } }]))
  child = spawn(cli, ['web', '--patch', overlay, '--no-open', '--port', '0'], { env, cwd: world, stdio: ['ignore','pipe','pipe'] })
  const launchUrl = await waitForWeb(child)
  browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {})
  page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => { if (process.env.E2E_DEBUG && response.url().includes('inner-voices/messages')) console.log('voice row',response.status(), response.url().split('?')[0]) })
  if (process.env.E2E_DEBUG) page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') console.log('browser:',message.text().slice(0,800)) })
  await page.goto(launchUrl)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Choose workspace', exact: true }).getByText('Default workspace', { exact: true }).waitFor()
  const input = page.locator('[data-composer-input][contenteditable="true"]').first()
  const prompt = '重构整个架构之前，我们应验证哪些关键假设？'
  await input.fill(prompt)
  await input.press('Enter')
  const card = page.locator('[data-inner-voice="logic"]')
  const content = card.locator('[data-inner-voice-content]')
  if (process.env.E2E_DEBUG) {
    await card.waitFor({ state:'attached', timeout:20000 })
    console.log('layout', await card.evaluate(el => { const chain=[]; for(let x=el; x; x=x.parentElement) chain.push([x.tagName,x.className,[...x.attributes].filter(a=>a.name.startsWith('data-')).map(a=>a.name+'='+a.value).join(' '),x.getBoundingClientRect().width,x.getBoundingClientRect().height,getComputedStyle(x).display]); return chain }))
    await page.screenshot({path: join(tmpdir(),'inner-voices-layout-debug.png')})
  }
  await card.waitFor({ timeout: 20000 })
  assert.match(await card.innerText(), /逻辑/)
  assert.equal(await content.innerText(), '先区分已知事实和等待验证的假设。')
  assert.ok(await card.locator('img').evaluate(img => img.complete && img.naturalWidth > 0), 'portrait must decode')
  await page.locator('p').filter({ hasText: hostReply }).waitFor()
  assert.equal(await card.count(), 1)
  if (process.env.DSH_SCREENSHOT) {
    await mkdir(dirname(resolve(process.env.DSH_SCREENSHOT)), { recursive: true })
    await page.screenshot({ path: resolve(process.env.DSH_SCREENSHOT) })
  }
  await page.reload()
  await card.waitFor()
  assert.equal(await card.count(), 1)
  assert.deepEqual(errors, [])
  console.log('PASS · packaged plugin installed, original Web conversation, Logic portrait/name/check/text, main assistant, reload')
} catch (error) {
  if (page) console.error('Last visible Web state:', (await page.locator('body').innerText({ timeout: 2500 }).catch(() => '')).slice(-1800))
  throw error
} finally {
  await browser?.close()
  if (child && child.exitCode === null && child.signalCode === null) {
    const closed = new Promise(ok => child.once('close', ok))
    child.kill('SIGTERM')
    const force = setTimeout(() => child.kill('SIGKILL'), 5000)
    await closed
    clearTimeout(force)
  }
  provider.closeAllConnections()
  await new Promise(ok => provider.close(ok))
  await rm(world, { recursive: true, force: true })
}
