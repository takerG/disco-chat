import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const [sourceArg, docsArg, mode] = process.argv.slice(2)
if (!sourceArg || !docsArg || (mode && mode !== '--check')) {
  throw new Error('Usage: node tests/live/report.mjs RUN_DIR DOCS_DIR [--check]')
}
const source = resolve(sourceArg)
const docs = resolve(docsArg)
const project = new URL('../../', import.meta.url)
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const [run, cases, target, additional, ...original] = await Promise.all([
  readJson(join(source, 'run.json')),
  readJson(new URL('cases.json', import.meta.url)),
  readFile(new URL('docs/voice-copy-acceptance.zh.md', project), 'utf8'),
  readJson(new URL('personas/skills.json', project)),
  ...['logic', 'intuition', 'ambition', 'vigilance', 'empathy', 'volition']
    .map(id => readJson(new URL('personas/' + id + '.json', project))),
])
const names = new Map([...original, ...additional].map(p => [p.id, p.displayName]))
const expectedIds = new Map([...names].map(([id, name]) => [name, id]))
for (const [i, old] of ['逻辑', '直觉', '野心', '警觉', '共情', '意志'].entries()) expectedIds.set(old, original[i].id)

const tables = [...target.matchAll(/^\| Query \|[^\n]+\n\|[- |]+\|\n((?:\|[^\n]+\|(?:\n|$))+)/gm)]
assert.deepEqual(tables.map(match => match[1].trim().split('\n').length), [9, 3], 'expected two acceptance tables with 9 and 3 queries')
const expected = tables.flatMap(match => match[1].trim().split('\n').map(line => {
  const parts = line.slice(1, -1).split('|').map(cell => cell.trim())
  assert.equal(parts.length, 3, 'expected Query, role and copy columns')
  const [queryCell, roleCell, copy] = parts
  const query = queryCell.replace(/^`(.*)`$/, '$1')
  const roleList = roleCell.split('，')[0].replace(/（主动）$/, '')
  const roleIds = roleList === '无' ? [] : roleList.split('、').map(name => {
    assert.ok(expectedIds.has(name), 'unknown expected role ' + name)
    return expectedIds.get(name)
  })
  return { query, roleIds, roleCell, copy }
}))

const ids = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
assert.equal(run.completed, ids.length)
assert.deepEqual(run.ids, ids, 'run.json did not finish the full suite in order')
assert.deepEqual(cases.map(c => c.id), ids, 'case manifest must preserve the original order')
assert.deepEqual(cases.map(c => c.query), expected.map(c => c.query), 'case inputs must exactly match the expectation tables')
assert.match(run.packageSha256, /^[a-f\d]{64}$/)
const guestCases = new Set(['10', '11'])

function duration(start, end) {
  const ms = Date.parse(end) - Date.parse(start)
  assert.ok(Number.isSafeInteger(ms) && ms >= 0, 'bad observation timestamps')
  return ms
}

function silence(row) {
  const route = row.calls.find(call => call.kind === 'route')
  const generate = row.calls.find(call => call.kind === 'generate')
  switch (row.outcome) {
    case 'no-auxiliary-call':
      assert.ok(!route && !generate)
      return '未发起路由或生成调用。' + (row.id === '08' ? '普通问候在模型调用前被快速过滤。' : '')
    case 'router-returned-empty':
      assert.deepEqual(route?.output, [])
      assert.ok(!generate)
      return '路由模型返回空候选，未发起生成调用。'
    case 'candidates-returned-no-card':
      assert.ok(route?.output?.length && !generate)
      return '路由模型返回了候选，未发起生成调用。仅凭传输记录无法区分阈值、冷却等具体筛选原因。'
    case 'no-visible-generation':
      assert.ok(generate)
      return generate.output?.length ? '生成模型返回了台词，插件没有保存或展示卡片。' : '生成模型返回空发言列表，页面没有卡片。'
    case 'host-error': return '主会话或命令失败，未完成本项验收。'
    case 'invalid-model-output': return '辅助模型的返回未通过结构化解析，页面没有卡片。'
    case 'auxiliary-request-incomplete': return '辅助模型请求未正常完成，页面没有卡片。'
    default: throw new Error('unrecognized empty outcome: ' + row.outcome)
  }
}

function compactCall(call) {
  assert.ok(['assistant', 'route', 'generate'].includes(call.kind))
  assert.equal(call.toolCount, 0, 'live copy evaluation must be tool-free')
  return {
    stage: call.kind, requestedModel: call.requestedModel, reportedModel: call.reportedModel ?? null,
    elapsedMs: call.finishedAt ? duration(call.startedAt, call.finishedAt) : null,
    httpStatus: call.httpStatus ?? null, complete: call.complete === true,
    ...(Object.hasOwn(call, 'format') ? { format: call.format } : {}),
    ...(Object.hasOwn(call, 'guest') ? { guest: call.guest } : {}),
    ...(call.error ? { error: call.error } : {}),
    ...(call.invalidJson ? { invalidJson: true } : {}),
    ...(Array.isArray(call.output) ? { output: call.output.map(item => call.kind === 'route'
      ? { voiceId: item.voiceId, relevance: item.relevance, importance: item.importance, reason: item.reason, guest: item.guest }
      : { voiceId: item.voiceId, content: item.content }) } : {}),
  }
}

async function inspect(item, exp) {
  const row = await readJson(join(source, item.id + '.json'))
  assert.equal(row.id, item.id)
  assert.equal(row.query, item.query, 'stored query differs from the case input')
  assert.equal(row.screenshot, row.id + '.png')
  const png = await readFile(join(source, row.screenshot))
  assert.ok(png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && png.length > 33, 'missing or invalid screenshot')
  const active = item.query.startsWith('/voices check ')
  assert.equal(row.visible.length, row.messages.length, 'DOM and history counts differ')
  const generated = row.calls.filter(c => c.kind === 'generate').flatMap(c => Array.isArray(c.output) ? c.output : [])
  const routed = row.calls.filter(c => c.kind === 'route').flatMap(call => {
    if (!Array.isArray(call.output) || call.format === 'silent') return []
    if (call.format === 'guest' && call.output.length) {
      const first = call.output[0]
      return [{ ...first, guest: call.guest ?? first.guest }]
    }
    return call.format === 'solo' ? call.output.slice(0, 1) : call.output
  })
  const actual = row.messages.map((m, i) => {
    const dom = row.visible[i]
    assert.ok(names.has(m.voiceId), 'unknown stored skill ' + m.voiceId)
    assert.equal(m.source, 'inner-voices')
    assert.equal(m.triggerEventId, String(row.seq))
    assert.equal(m.sessionId, row.sessionId)
    assert.equal(m.check.type, active ? 'active' : 'passive')
    assert.equal(m.check.success, true)
    assert.equal(dom.id, m.voiceId, 'DOM and history order differs')
    assert.equal(dom.content, m.content, 'DOM and stored speech differ')
    const canonicalName = names.get(m.voiceId)
    assert.equal(m.visual?.displayName, canonicalName)
    const title = m.guest ? m.guest.name + ' · ' + canonicalName : m.visual.name + ' · ' + canonicalName
    assert.equal(dom.title, title, 'visible speaker label differs from stored speaker')
    assert.ok(generated.some(line => line.voiceId === m.voiceId && line.content === m.content), 'displayed speech missing from generation output')
    if (m.guest) {
      assert.ok(m.guest.anchor && row.query.includes(m.guest.anchor), 'guest anchor absent from original query')
      assert.ok(routed.some(c => c.voiceId === m.voiceId && c.guest?.name === m.guest.name && c.guest?.anchor === m.guest.anchor), 'guest identity missing from route response')
    }
    return { voiceId: m.voiceId, canonicalName, guest: m.guest ?? null, title, content: m.content, check: m.check }
  })
  assert.equal(new Set(actual.map(v => v.voiceId)).size, actual.length, 'duplicate skill card')
  const issues = []
  const stages = row.calls.map(compactCall)
  if (row.hostOutcome !== (active ? 'success' : 'completed')) issues.push('宿主未正常完成')
  if (stages.some(s => !s.complete || s.httpStatus !== 200 || s.error || s.invalidJson)) issues.push('存在失败或不完整的模型响应')
  const missing = exp.roleIds.filter(id => !actual.some(v => v.voiceId === id))
  const excess = actual.filter(v => !exp.roleIds.includes(v.voiceId))
  if (missing.length) issues.push('少了' + missing.map(id => names.get(id)).join('、'))
  if (excess.length) issues.push('多了' + excess.map(v => v.canonicalName).join('、'))
  if (guestCases.has(item.id) && !actual.some(v => exp.roleIds.includes(v.voiceId) && v.guest)) issues.push('预期技能没有以客串身份开口')
  if (item.id === '12' && actual.some(v => v.voiceId === 'interfacing' && v.guest)) issues.push('能工巧匠使用了客串身份')
  if (!actual.length && !['no-auxiliary-call', 'router-returned-empty', 'candidates-returned-no-card', 'no-visible-generation'].includes(row.outcome)
    && !issues.length) issues.push('空卡源自运行失败')
  const emptyReason = actual.length ? null : silence(row)
  return {
    png, evidence: {
      id: item.id, query: item.query, startedAt: row.startedAt, elapsedMs: duration(row.startedAt, row.finishedAt),
      sessionId: row.sessionId, anchorSeq: row.seq, expected: { ids: exp.roleIds, labels: exp.roleIds.map(id => names.get(id)), sample: exp.copy },
      pass: !issues.length, issues, hostOutcome: row.hostOutcome, outcome: row.outcome, emptyReason, cards: actual,
      calls: stages, screenshot: row.screenshot, screenshotSha256: createHash('sha256').update(png).digest('hex'),
    },
  }
}

const observations = []
for (const [i, item] of cases.entries()) {
  try { observations.push(await inspect(item, expected[i])) }
  catch (error) { throw new Error('Evidence mismatch in case ' + item.id + ': ' + error.message, { cause: error }) }
}
const results = observations.map(r => r.evidence)
assert.equal(new Set(results.map(r => r.sessionId)).size, results.length, 'sessions must be independent')
const score = rows => rows.filter(r => r.pass).length + '/' + rows.length
const compact = {
  runId: run.id, dsh: run.dsh, packageSha256: run.packageSha256, timeoutMs: run.timeoutMs,
  modelsReported: [...new Set(results.flatMap(r => r.calls.map(c => c.reportedModel)).filter(Boolean))],
  results,
}

function section(row) {
  const labels = row.expected.labels.join('、') || '无'
  const qualifier = guestCases.has(row.id) ? '（物件客串）' : row.id === '12' ? '（技能本人）' : ''
  const cards = row.cards.map(card => '**' + cell(card.title) + '**　' + cell(card.content))
  const table = [
    '| | 预期 | 同次真实会话 |',
    '| --- | --- | --- |',
    '| 触发角色 | ' + labels + qualifier + ' | ' + (row.cards.map(c => cell(c.title)).join('、') || '无') + ' |',
    '| 文案 | ' + cell(row.expected.sample) + ' | ' + (cards.join('<br><br>') || row.emptyReason) + ' |',
  ].join('\n')
  return [
    '## ' + row.id + '　' + row.query,
    table,
    '**角色与形式**　' + (row.pass ? '符合预期。' : '未达预期。' + row.issues.join('，') + '。'),
    '![用例 ' + row.id + ' 的 DSH 原生会话](evidence/voices/' + row.screenshot + ')',
  ].join('\n\n')
}
function cell(text) {
  return text.replaceAll('|', '\\|').replaceAll('\n', '<br>')
}

const review = await readFile(join(docs, 'voice-copy-review.zh.md'), 'utf8').catch(error => {
  if (error.code === 'ENOENT') return ''
  throw error
})
const report = [
  '# Inner Voices 中文文案真实模型验收',
  '原有 9 项的角色集合符合预期 ' + score(results.slice(0, 9)) + '，新增 3 项的角色集合与客串形式符合预期 ' + score(results.slice(9)) + '。',
  '每项使用独立 DSH Web 会话。发言顺序不计入角色集合，额外出现或缺少角色均记为未达预期。第 10、11 项还须由预期技能借物件开口，第 12 项须由能工巧匠本人开口。此计分衡量角色和呈现形式，台词质量可用样稿与实录逐条比较。',
  'DSH 版本为 `' + run.dsh + '`，模型响应标识为 `' + compact.modelsReported.join('、') + '`，辅助调用总时限为 ' + run.timeoutMs + ' 毫秒。每条实录均以页面可见文字、会话观点记录和生成阶段返回三方核对。截图来自同次运行。[调用阶段、耗时及结构化证据](evidence/voices/run.json)',
  ...(review.includes('<!-- run-id: ' + run.id + ' -->') ? ['[逐条文案点评、超时与同包重试](voice-copy-review.zh.md)'] : []),
  ...results.map(section),
].join('\n\n') + '\n'

if (mode !== '--check') {
  const evidenceDir = join(docs, 'evidence/voices')
  await mkdir(evidenceDir, { recursive: true })
  for (const { png, evidence } of observations) await writeFile(join(evidenceDir, evidence.screenshot), png)
  await writeFile(join(evidenceDir, 'run.json'), JSON.stringify(compact, null, 2) + '\n')
  await writeFile(join(docs, 'voice-copy-live.zh.md'), report)
}
console.log('Validated ' + results.length + ' independent cases. Original ' + score(results.slice(0, 9)) + ', situational ' + score(results.slice(9)) + (mode === '--check' ? ' (no files written).' : '.'))
