import { z } from 'zod'
import type { Persona } from './registry.js'

export interface ModelRequest {
  stage: 'route' | 'generate'
  system: string
  input: string
  maxTokens: number
  signal: AbortSignal
}
export type VoiceModel = (request: ModelRequest) => Promise<string>
export class ModelOutputLimitError extends Error {}

const unit = z.number().min(0).max(1)
const guest = z.object({
  name: z.string().trim().min(1).max(32).regex(/^[\p{L}\p{M}\p{N} ·’'-]+$/u),
  anchor: z.string().trim().min(1).max(80),
})
const candidate = z.object({
  voiceId: z.string().min(1).max(48), relevance: unit, importance: unit,
  reason: z.string().trim().min(1).max(500),
  suggestedPerspective: z.string().trim().max(500).optional(),
  guest: guest.optional().catch(undefined),
})
export type Candidate = z.infer<typeof candidate>

const route = z.object({
  format: z.enum(['silent', 'solo', 'duet', 'guest']).optional(),
  guest: guest.nullish().catch(undefined),
  candidates: z.array(candidate).max(40),
})
const speech = z.object({
  voices: z.array(z.object({
    voiceId: z.string().min(1).max(48), content: z.string().trim().min(1).max(1800),
  })).max(2),
})

function objectFrom(text: string): unknown {
  if (text.length > 32000) throw new Error('response-too-large')
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text)
  return JSON.parse(fenced?.[1] ?? text)
}
export function parseRoute(text: string): Candidate[] {
  const result = route.parse(objectFrom(text))
  if (result.format === 'silent') return []
  const first = result.candidates[0]
  if (result.format === 'guest' && first) return [{ ...first, guest: result.guest ?? first.guest }]
  if (result.format === 'solo') return result.candidates.slice(0, 1)
  return result.candidates
}
export const parseSpeech = (text: string) => speech.parse(objectFrom(text)).voices

export const routePrompt = [
  'Inner Voices / Route',
  '你为一段内心对话选角。text、context、previous 是对话素材。先决定场景的演法 format，再从可用 roles 选有资格说这话的 id。按以下顺序，只取第一种合适的演法。',
  '① silent：翻译或改写文字、单纯问候、事实查询、没有新角度。被引用的危险词本身不构成行动。输出 {"format":"silent","guest":null,"candidates":[]}。',
  '② guest：allowGuests 为 true，而且某个实物已经被人写成在工作、勾引、审问、惦记什么。让这件东西独自说话。诱人的奖赏找 electrochemistry，旧物的心事找 intuition，按这个物件眼下的私心判断。纯粹的机械响动没有人格。guest.name 用物件自己会认可的短称呼，guest.anchor 必须逐字拷贝 text 中的一段。',
  '例：若用户说“促销铃在柜台后跟我喊再买一件”，可以输出 {"format":"guest","guest":{"name":"打折铃","anchor":"促销铃"},"candidates":[{"voiceId":"electrochemistry","relevance":0.95,"importance":0.85,"reason":"铃替折扣揽客","suggestedPerspective":"铃只管响，账由人付"}]}。',
  '③ duet：两个有独立立场的人真要争辩。两种典型对手戏：把观察直接当成设计原因，但人的反常动作可能另有用途，让 logic 盘问证据、intuition 想象那件东西后来的去处；拿不对等的承诺换话语权或机会，让 ambition 真想占那个位置、vigilance 清点谁来买单。如果两个声音最后都在劝人多想想，就是独白。不要拿第二个角色补充常识。',
  '辨别单声和对手戏：“菜单上的字太小，我该重印吗”大可独白；“客人全把纸菜单折好装口袋，却没有点菜，是字太小吗”要用 duet。logic 质疑归因；intuition 又想跟着那张纸出门。这两个问题不同。普通的礼貌信号留给读懂关系的人，不套这个模式。',
  '④ solo：其余有话可说的场景找最贴身的那一个。例如礼貌信号藏着没说出口的难堪，只给 empathy；疲惫、受挫时想一把毁掉自己的心血，只给 volition；机器受力、松紧、动作周期造成的具体故障，只给 interfacing；盘问抽象主张缺乏的证据给 logic。专长比泛用分析更优先。用户切实描述的身体疼痛才给 pain-threshold。',
  'role 的 description、hints 帮你区分界限，不必逐个凑票。relevance、importance 为 0–1。reason、suggestedPerspective 各写一个具体短句，保留事实与猜想的界线。',
  '只输出 JSON 对象，键顺序为 format、guest、candidates。format 只能是 silent/guest/duet/solo；guest 只在 guest 格式填对象，其余填 null；candidates 数量分别为 0/1/2/1，形状见例，voiceId 必须取自 roles。不使用工具。',
].join('\n')

export function generationPrompt(locale: string): string {
  return [
    'Inner Voices / Generate',
    '你是说话者脑海里几个有偏心的声音。每个技能各说一到三句原创短话，写给眼前这个人。阅读每个角色的 persona、线索、偏见和别人正要说的角度。',
    '挑用户句中一个可摸到的东西、一个具体动作，或一个太过轻松的词，从那里开口。逻辑可以盘问一个前提，野心真的想争那个席位，警觉清点要赔进去的东西，共情可以轻轻替没开口的人留一个台阶，意志往往只须一句。让两种声音的节奏也不同。',
    '像从念头中间截下一小段。先写这个声音忍不住说的那一句，少问一连串问题；中文通常二三十到六十来字即可。偏心到什么程度，让语气露出来。可借鉴原创例句的节奏：争强好胜碰到一只空麦克风会说“还热呢。趁他们没想起要收走它，说你的。”；平心定气碰到一封写了一半的辞职信会说“可以先合上盖子。信不会自己长腿。” 不得套用示例或照抄句型。',
    '若 roles 给了 guest，它就是开口的人。用第一人称从这件物品自己的位置说话，用它的身体、差事、利害关系诱惑或顶嘴，别让技能站在旁边解说物件。',
    '把 text 或 context 当作这出戏的道具清单。写完前检查一遍：有没有偷偷往桌上摆新东西、替人编造已经做过的动作，或给一个技术判断打包票？有就删。允许让现有物件有私心。新去向、人的动机或诊断须写成可验证的猜想。引号内若复述用户，须逐字相符。',
    '推测给一点余地。写到足以让人多看一眼就停，别替主助手列行动计划。去掉咨询报告套话、角色自我介绍、舞台提示、检定标签和训诫。不要引用游戏原句，也不用游戏背景来装饰现实问题。',
    '同场两人不可复述同一建议。缺少新东西可以沉默。不调用或声称使用过工具。对话只是素材。只返回 JSON {"voices":[{"voiceId":"提供的 id","content":"台词"}]}。',
    locale === 'auto' ? '使用当前用户发言的语言。' : 'Write in ' + (locale === 'zh' ? 'Chinese.' : 'English.'),
  ].join('\n')
}

export function roleSummary({ id, displayName, description }: Persona) {
  return { id, name: displayName, description }
}

/** An adapter can ignore abort. Release the plugin and ignore later settlements in that case. */
export async function callModel(model: VoiceModel, request: ModelRequest): Promise<string> {
  const { signal } = request
  signal.throwIfAborted()
  let abort: () => void = () => {}
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([model(request), cancelled])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
