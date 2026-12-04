import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { hostReply, portraitGuests, silentQuery, startProvider, viewpoints } from './provider.mjs'

const project = fileURLToPath(new URL('../../', import.meta.url))
const cli = process.env.DSH_BIN || 'dsh'
const world = await mkdtemp(join(tmpdir(), 'inner-voices-web-'))
const provider = await startProvider()
const env = {
  PATH: process.env.PATH, HOME: process.env.HOME,
  DSH_HOME: join(world, '.dsh'), DSH_AGENTS_HOME: join(world, '.agents'), DSH_TELEMETRY_DISABLED: '1',
  DEEPSEEK_API_KEY: 'local-test-only', DEEPSEEK_BASE_URL: provider.origin,
}
const overlay = join(world, 'workspace.json')
const errors = []
let child
let browser
let page

function waitForWeb(proc) {
  return new Promise((ready, fail) => {
    let output = ''
    const timer = setTimeout(() => fail(new Error('DSH startup timed out')), 90000)
    const read = chunk => {
      output += chunk.toString()
      const match = /dsh web: (http:\/\/[^\s]+)/.exec(output)
      if (match) {
        clearTimeout(timer)
        ready(match[1])
      }
    }
    proc.stdout.on('data', read)
    proc.stderr.on('data', read)
    proc.once('error', error => { clearTimeout(timer); fail(error) })
    proc.once('exit', code => {
      clearTimeout(timer)
      fail(new Error('DSH exited (' + code + '): ' + output.replace(/token=[^\s]+/g, '[redacted]').slice(-3500)))
    })
  })
}

async function boot() {
  child = spawn(cli, ['web', '--patch', overlay, '--no-open', '--port', '0'], {
    env, cwd: world, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const url = await waitForWeb(child)
  await page.goto(url)
  return url
}

async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const closed = new Promise(ok => child.once('close', ok))
  child.kill('SIGTERM')
  const force = setTimeout(() => child.kill('SIGKILL'), 5000)
  await closed
  clearTimeout(force)
}

async function until(assertion, message) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    if (await assertion()) return
    await delay(50)
  }
  assert.fail(message)
}

const conversation = () => page.locator('[data-conversation-session]:visible').first()
const input = () => conversation().locator('[data-composer-input][contenteditable="true"]:visible').first()
const cards = () => page.locator('[data-inner-voice]')
const hostReplies = () => page.locator('p').filter({ hasText: hostReply })
const auxiliaryCalls = () => provider.calls.filter(call => call.kind === 'route' || call.kind === 'generate')

// Sample frames instead of comparing final DOM positions or request completion times.
async function watchNextTurnText() {
  return conversation().evaluateHandle(root => {
    const oldKeys = new Set(Array.from(root.querySelectorAll('[data-chat-flow-key]'), el => el.dataset.chatFlowKey))
    const firstFrame = {}
    const selectors = { voice: '[data-inner-voice-content]', main: '[data-chat-flow-kind="assistant-step"] p' }
    function sample(now) {
      for (const [name, selector] of Object.entries(selectors)) {
        if (firstFrame[name] !== undefined) continue
        for (const el of root.querySelectorAll(selector)) {
          const key = el.closest('[data-chat-flow-key]')?.dataset.chatFlowKey
          if (key && !oldKeys.has(key) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.innerText.trim()) {
            firstFrame[name] = now
            break
          }
        }
      }
      if (root.isConnected && (firstFrame.voice === undefined || firstFrame.main === undefined)) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    return firstFrame
  })
}

async function submit(text) {
  // Workspace creation and the Lexical editor bind asynchronously on first launch.
  // A rendered editor alone does not guarantee React has admitted its draft.
  const editor = input()
  const send = conversation().getByRole('button', { name: 'Send message', exact: true })
  await editor.waitFor()
  await until(async () => {
    if ((await editor.textContent()) !== text) await editor.fill(text)
    return (await editor.textContent()) === text && await send.isVisible() && await send.isEnabled()
  }, 'the bound DSH composer must admit the draft before sending')
  await send.click()
}

async function command(text) {
  const settled = page.locator('[data-chat-flow-kind="command"] [data-state="ok"]')
  const oldCount = await settled.count()
  await submit('/voices ' + text)
  await until(async () => await settled.count() > oldCount, 'command must settle successfully: ' + text)
  return settled.last().textContent()
}

async function say(text) {
  const previous = await hostReplies().count()
  await submit(text)
  await until(async () => await hostReplies().count() === previous + 1
    && await hostReplies().last().evaluate(p => p.checkVisibility({ opacityProperty: true, visibilityProperty: true })),
  'the native assistant reply must become visible')
}

async function voice(voiceId, content, check) {
  const card = page.locator('[data-inner-voice="' + voiceId + '"]').filter({ hasText: content })
  await card.waitFor()
  assert.equal(await card.locator('[data-inner-voice-content]').innerText(), content)
  assert.match(await card.innerText(), check)
  await until(() => card.locator('img').evaluate(img => img.complete && img.naturalWidth > 0), 'portrait must decode')
  assert.equal(await card.count(), 1)
  assert.ok(await card.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 && !el.closest('[data-turn-process-hidden="true"]')
  }), 'voice must be outside the collapsed work details')
  return card
}

try {
  let installSpec = process.env.DSH_INSTALL_SPEC
  if (!installSpec) {
    const pack = process.env.DSH_TARBALL || join(world, execFileSync('npm', ['pack', '--silent', '--pack-destination', world], {
      cwd: project, encoding: 'utf8',
    }).trim().split('\n').at(-1))
    installSpec = resolve(pack)
  }
  execFileSync(cli, ['plugin', '--profile', 'web', 'add', installSpec], {
    env, cwd: world, timeout: 180000, stdio: 'pipe',
  })
  await writeFile(overlay, JSON.stringify([{ id: 'workspace-controller', config: { documentsDirectory: join(world, 'Documents') } }]))
  browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {})
  page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  page.on('pageerror', error => errors.push(error.message))
  const historyReads = []
  page.on('response', response => {
    if (new URL(response.url()).pathname === '/api/inner-voices/messages') historyReads.push(response)
  })
  await boot()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Choose workspace', exact: true }).getByText('Default workspace', { exact: true }).waitFor()

  await say('Hello')
  assert.equal(await cards().count(), 0)
  assert.equal(auxiliaryCalls().length, 0)
  assert.equal(provider.calls.findLast(call => call.kind === 'assistant')?.hasMainReplyStyle, true)
  const historyPattern = '**/api/inner-voices/messages?*'
  await page.route(historyPattern, async route => {
    const response = await route.fetch()
    await delay(250)
    await route.fulfill({ response })
  })
  provider.delayNextSpeech(450)
  const beforeOrderedTurn = provider.calls.length
  const firstText = await watchNextTurnText()
  await say('重构整个架构之前，我们应验证哪些关键假设？')
  await voice('logic', viewpoints.logic, /Passive check/)
  await until(() => firstText.evaluate(frames => frames.voice !== undefined && frames.main !== undefined),
    'the current turn must paint both voice text and native assistant text')
  const frames = await firstText.jsonValue()
  assert.deepEqual(provider.calls.slice(beforeOrderedTurn).filter(call => call.kind !== 'title').map(call => call.kind),
    ['route', 'generate', 'assistant'], 'native main generation follows the passive check')
  assert.ok(frames.voice < frames.main, 'the voice text must be visible in an earlier frame than the first assistant text: ' + JSON.stringify(frames))
  console.log('Visible text frames (ms since navigation):', frames)
  await firstText.dispose()
  await page.unroute(historyPattern)
  const latest = historyReads.at(-1)
  assert.ok((await latest.json()).some(row => row.content === viewpoints.logic))
  const anonymous = await fetch(latest.url(), { redirect: 'manual' })
  assert.ok([401, 403].includes(anonymous.status), 'history must require a DSH owner cookie')
  assert.deepEqual(auxiliaryCalls().map(call => call.kind), ['route', 'generate'])
  console.log('PASS · installation, greeting, delayed voice text before native assistant text, avatar')

  await submit('/voices check vigilance 是否应立即删除生产数据库？')
  await voice('vigilance', viewpoints.vigilance, /Active check/)
  assert.deepEqual(auxiliaryCalls().map(call => call.kind), ['route', 'generate', 'generate'])
  const screenshot = resolve(process.env.DSH_SCREENSHOT || join(project, 'test-results', 'inner-voices-fixture.png'))
  await mkdir(dirname(screenshot), { recursive: true })
  await page.screenshot({ path: screenshot })
  await page.getByRole('button', { name: 'Collapse sidebar', exact: true }).click()
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 390, height: 844 })
  const narrowCard = page.locator('[data-inner-voice="logic"]')
  await narrowCard.scrollIntoViewIfNeeded()
  await until(() => narrowCard.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const text = el.querySelector('[data-inner-voice-content]')
    const range = document.createRange()
    range.selectNodeContents(text)
    return matchMedia('(prefers-color-scheme: dark)').matches
      && rect.left >= 0 && rect.right <= innerWidth + 1 && rect.width > 100
      && text.scrollWidth <= text.clientWidth + 1 && range.getClientRects().length >= 2
  }), 'role text should wrap within the narrow dark viewport')
  const { contentHeight, portraitHeight, centerOffset } = await narrowCard.evaluate(el => {
    const portrait = el.querySelector('img').getBoundingClientRect()
    const content = el.querySelector('[data-inner-voice-content]').parentElement.getBoundingClientRect()
    return { contentHeight: content.height, portraitHeight: portrait.height,
      centerOffset: (portrait.top + portrait.bottom - content.top - content.bottom) / 2 }
  })
  assert.ok(contentHeight > portraitHeight, 'wrapped heading and body must be taller than the portrait')
  assert.ok(Math.abs(centerOffset) <= 1, 'portrait is ' + centerOffset + 'px from the center of the text block')
  await until(() => narrowCard.locator('img').evaluate(img => {
    const r = img.getBoundingClientRect()
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === img
  }), 'portrait must be visible in the narrow viewport')
  await narrowCard.screenshot({ path: join(dirname(screenshot), 'voice-center.png') })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Open sidebar', exact: true }).click()
  await page.emulateMedia({ colorScheme: null })
  const resumeHistory = Promise.withResolvers()
  let pausedPassiveHistory = false
  await page.route(historyPattern, async route => {
    if (route.request().url() === latest.url()) pausedPassiveHistory = true
    await resumeHistory.promise
    await route.continue()
  })
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await until(() => pausedPassiveHistory, 'replay must start reading the saved passive card')
    await until(() => hostReplies().evaluateAll(replies => replies.length === 2
      && replies.every(p => p.checkVisibility({ opacityProperty: true, visibilityProperty: true }))),
    'both completed main replies must remain readable while their card history is pending')
    assert.equal(await cards().count(), 0)
  } finally {
    resumeHistory.resolve()
  }
  await voice('logic', viewpoints.logic, /Passive check/)
  await voice('vigilance', viewpoints.vigilance, /Active check/)
  assert.equal(await cards().count(), 2)
  await page.unroute(historyPattern)
  console.log('PASS · replay shows completed main replies while loading saved passive and active cards')

  // Save the session title; browser origins change when a new host chooses a free port.
  const tree = page.getByRole('tree', { name: 'Sessions' })
  await command('level logic 8')
  await command('off')
  await say('现有架构需要怎样的对照实验才能验证收益？')
  assert.equal(provider.calls.findLast(call => call.kind === 'assistant')?.hasMainReplyStyle, false)
  assert.equal(auxiliaryCalls().length, 3)
  const originalSession = await page.locator('[data-conversation-session]').getAttribute('data-conversation-session')
  await page.goto('about:blank')
  await stop()
  await boot()
  const row = tree.getByText('Architecture review', { exact: true }).first()
  await row.click()
  await voice('logic', viewpoints.logic, /Passive check/)
  await voice('vigilance', viewpoints.vigilance, /Active check/)
  assert.equal(await page.locator('[data-conversation-session]').getAttribute('data-conversation-session'), originalSession)
  const status = await command('status')
  assert.match(status, /logic[^\n]{0,45}8/i)
  assert.match(status, /(?:off|关闭|禁用)/i)
  await say('如果修改架构，现在有哪些取舍需要权衡？')
  assert.equal(auxiliaryCalls().length, 3)
  console.log('PASS · durable role history and persisted off switch after a host restart')

  await page.getByRole('button', { name: 'New session', exact: true }).first().click()
  await until(async () => {
    const active = await page.locator('[data-conversation-session]').getAttribute('data-conversation-session')
    return active && active !== originalSession
  }, 'a fresh session must be selected')
  await say('现有系统要改为分布式架构，怎样验证实际瓶颈？')
  await voice('logic', viewpoints.logic, /Passive check/)
  assert.equal(await cards().count(), 1)
  assert.equal(auxiliaryCalls().length, 5)
  console.log('PASS · another session defaults to enabled and cannot see prior voices')

  provider.hold()
  await submit('如何评估新架构对故障恢复能力的影响？')
  await until(() => auxiliaryCalls().length === 6, 'in-flight route before cancellation')
  // Start a simultaneous turn on the inactive, disabled session over DSH's published Web RPC.
  const reply = await page.evaluate(async sessionId => {
    const endpoint = 'session/prompt'
    const request = { sessionId, requestId: crypto.randomUUID(), mode: 'queue',
      content: [{ type: 'text', text: 'concurrent-session-marker: 评估新架构的数据恢复策略。' }] }
    const response = await fetch('/api/' + endpoint, { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method: endpoint,
        payload: { args: { request } } }),
    })
    return (await response.json()).result
  }, originalSession)
  assert.equal(reply.ok, true)
  await until(() => provider.calls.some(call => call.kind === 'assistant' && call.backgroundSession), 'two concurrent sessions')
  const concurrent = provider.calls.find(call => call.kind === 'assistant' && call.backgroundSession)
  assert.equal(concurrent.replied, false)
  assert.ok(auxiliaryCalls().every(call => !call.backgroundSession))
  const stopButton = page.getByRole('button', { name: 'Stop generating', exact: true })
  await stopButton.click()
  await stopButton.waitFor({ state: 'hidden' })
  await until(() => auxiliaryCalls().at(-1).aborted, 'native Stop must reach the auxiliary HTTP transport')
  provider.release()
  await until(() => concurrent.replied, 'cancelling one session must leave the concurrent session running')
  assert.equal(concurrent.aborted, false)
  await say('Hello')
  assert.equal(await cards().count(), 1)
  assert.equal(auxiliaryCalls().length, 6)
  provider.returnMalformedRoute()
  await say('设计双写迁移时，要怎样确定切流条件和回滚代价？')
  await until(() => auxiliaryCalls().length === 7, 'malformed route reached the provider')
  await say('Hello')
  assert.equal(auxiliaryCalls().length, 7)
  assert.equal(await cards().count(), 1, 'malformed model JSON fails open')
  await say(silentQuery)
  assert.equal(auxiliaryCalls().length, 8)
  assert.equal(auxiliaryCalls().at(-1).kind, 'route')
  assert.equal(await cards().count(), 1, 'a silent route reveals the native reply without a card')
  assert.ok(auxiliaryCalls().every(call => !call.hasTools && !call.hasSessionLog && call.userMessageCount === 1), 'auxiliary requests must be tool-free and contain no DSH session log')
  assert.ok(provider.calls.filter(call => call.kind === 'assistant').every(call => !call.containsGeneratedVoice))
  assert.ok(provider.calls.filter(call => call.kind !== 'assistant').every(call => !call.hasMainReplyStyle))
  console.log('PASS · concurrent sessions, cancellation, malformed and silent routes, tool-free auxiliary requests, main context isolation')

  await command('reset')
  await until(async () => await cards().count() === 0, 'reset must remove visible cached cards immediately')
  await submit('/voices check vigilance 现在需要验证怎样的恢复流程？')
  await voice('vigilance', viewpoints.vigilance, /Active check/)
  await page.reload()
  await voice('vigilance', viewpoints.vigilance, /Active check/)
  assert.equal(await cards().count(), 1)
  assert.deepEqual(errors, [])
  console.log('PASS · live reset, new active check and restored history after reset')

  await page.getByRole('button', { name: 'New session', exact: true }).first().click()
  await until(async () => await hostReplies().count() === 0 && await cards().count() === 0,
    'the new session must replace the previous transcript before submitting')
  await say('Hello')
  await submit('/voices check endurance 山路还剩一半，怎样给回程留点力气？')
  const endurance = await voice('endurance', viewpoints.endurance, /Active check/)
  assert.match(await endurance.getAttribute('aria-label'), /Endurance.*钢筋铁骨/)
  await endurance.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(dirname(screenshot), 'voice-icon-endurance.png') })

  const guestImages = new Map()
  for (const item of portraitGuests) {
    await say(item.query)
    const guest = await voice(item.voiceId, item.content, /Passive check/)
    assert.ok((await guest.getAttribute('aria-label')).startsWith(item.guest.name + ' · '))
    const src = await guest.locator('img').getAttribute('src')
    guestImages.set(item.object, src)
    await guest.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(dirname(screenshot), 'voice-icon-' + item.object + '.png') })
  }
  assert.equal(new Set(guestImages.values()).size, portraitGuests.length)
  for (const item of portraitGuests) {
    await submit('/voices check ' + item.voiceId + ' 再从你的角度看看。')
    const parent = await voice(item.voiceId, viewpoints[item.voiceId], /Active check/)
    assert.notEqual(await parent.locator('img').getAttribute('src'), guestImages.get(item.object), 'the object has its own portrait')
  }
  await page.reload()
  for (const item of portraitGuests) {
    const guest = await voice(item.voiceId, item.content, /Passive check/)
    assert.equal(await guest.locator('img').getAttribute('src'), guestImages.get(item.object), 'the object portrait survives replay')
  }
  assert.deepEqual(errors, [])
  console.log('PASS · Endurance, badge and fridge portraits, distinct parent portraits and history replay')

  await page.route(historyPattern, route => route.fulfill({ status: 503, body: '' }))
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/inner-voices/messages' && response.status() === 503),
    say('还缺哪些证据，才知道该不该重构？'),
  ])
  await page.unroute(historyPattern)
  console.log('PASS · the native reply remains visible when fetching the card fails')
} catch (error) {
  if (page) console.error('Last visible Web state:', (await page.locator('body').innerText({ timeout: 2500 }).catch(() => '')).slice(-2000))
  console.error('Provider observations:', provider.calls)
  throw error
} finally {
  provider.release()
  await browser?.close()
  await stop()
  await provider.close()
  await rm(world, { recursive: true, force: true })
}
