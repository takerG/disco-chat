import type { VoiceMessage } from '../message.js'

// The keys are also filenames in assets/portraits. Use concrete nouns in the
// object vocabulary: the guest's anchor is a short excerpt from the scene.
const objectWords = {
  'object-badge': '工牌|胸牌|工作证|员工证|通行证|门禁卡|胸卡|名牌|徽章|badge|badges|id card|staff pass|employee id|access card|name tag|lanyard',
  'object-key': '钥匙|鑰匙|钥匙串|钥匙扣|门钥匙|key|keys|keyring|keychain|key fob',
  'object-letter': '信封|信件|书信|来信|旧信|一封信|回信|情书|家书|邮戳|明信片|纸条|便签|信纸|letter|letters|envelope|postcard|handwritten note|sticky note',
  'object-fridge': '冰箱|冷柜|冰柜|冷藏柜|冷冻柜|fridge|freezer|refrigerator|icebox',
  'object-clock': '时钟|挂钟|闹钟|座钟|表盘|钟表|钟摆|怀表|手表|计时器|clock|clocks|alarm clock|wristwatch|stopwatch|pocket watch|clockmaker|watchmaker|timer',
  'object-phone': '手机|電話|电话|手提电话|听筒|座机|话筒线|phone|phones|smartphone|cellphone|cell phone|mobile phone|telephone|landline|handset',
  'object-clothing': '领带|围巾|外套|大衣|夹克|雨衣|衬衫|衣服|袜子|手套|帽子|皮鞋|靴子|衣架|necktie|tie|scarf|coat|jacket|shirt|gloves|hat|boots|clothes',
  'object-transit': '车票|船票|机票|登机牌|地铁卡|公交卡|月台票|乘车券|列车|地铁|公车|公交车|ticket|tickets|ticket stub|train ticket|bus ticket|boarding pass|bus pass|metro card|transit pass|train|subway|tram',
  'object-light': '路灯|台灯|街灯|灯泡|灯管|吊灯|壁灯|手电筒|灯笼|夜灯|灯光|盏灯|照明灯|灯罩|light|lights|lamp|lamps|lightbulb|light bulb|streetlight|streetlamp|lantern|flashlight',
} as const

// In addition to each durable ID, recognise canonical names (including the
// six older English IDs), then specific occupations or skills in a persona.
const skillWords = {
  logic: '逻辑思维|逻辑|推理|因果|逻辑学家|演绎|logician|reasoning|deduction|causality',
  intuition: '内陆帝国|直觉|预感|梦境|联想|inland empire|dreamer|dreams|premonition',
  ambition: '争强好胜|野心|权威|指挥官|号令|authority|commander|ambitious',
  vigilance: '疑神疑鬼|警觉|警戒|威胁|哨兵|half light|sentry|watchdog|danger',
  empathy: '通情达理|共情|同理心|体谅|倾听者|compassion|empath|empathetic|listener',
  volition: '平心定气|意志|自制力|克制|自律|willpower|self control|discipline',
  encyclopedia: '博学多闻|百科|档案员|学者|典故|冷知识|encyclopaedia|archivist|scholar|historian|trivia',
  rhetoric: '能说会道|雄辩|辩论|措辞|修辞|orator|rhetorician|debater|debate',
  drama: '故弄玄虚|戏剧|演员|演技|表演|伪装|actor|actress|theatre|theater|acting',
  conceptualization: '标新立异|创意|艺术家|设计师|构图|灵感|artist|designer|creativity|conceptualisation',
  'visual-calculus': '见微知著|轨迹|重建现场|空间推演|足迹|trajectory|reconstruction|forensics',
  'esprit-de-corps': '同舟共济|战友|团队默契|同僚|camaraderie|solidarity|comrades',
  suggestion: '循循善诱|劝说|说服|斡旋|调解|mediator|persuasion|negotiator',
  endurance: '钢筋铁骨|耐力|续航|体力储备|stamina|marathon|pacing',
  'pain-threshold': '坚忍不拔|疼痛|钝痛|忍痛|pain|aching|soreness',
  'physical-instrument': '强身健体|肌肉|举重|力气|muscle|weightlifting|strongman',
  electrochemistry: '食髓知味|馋嘴|甜食|瘾头|贪嘴|craving|cravings|sweet tooth|temptation',
  shivers: '天人感应|街区|城市脉搏|街声|cityscape|neighbourhood|neighborhood|urban atmosphere',
  'hand-eye-coordination': '眼明手巧|手眼协调|瞄准|准头|marksmanship|hand eye|aiming',
  perception: '五感发达|感官|嗅觉|听觉|观察员|senses|observer|scent|hearing',
  'reaction-speed': '反应速度|反射神经|反应力|反应快|reflex|reflexes|reaction time',
  'savoir-faire': '鬼祟玲珑|潜行|悄无声息|身法|stealth|nimble|agility',
  interfacing: '能工巧匠|机械|修理|维修|工匠|零部件|技师|mechanic|repair|mechanical|tinkerer',
  composure: '从容自若|镇静|仪态|风度|克服慌乱|poise|composed|demeanor|demeanour',
} as const

export type PortraitId = keyof typeof objectWords | keyof typeof skillWords

function englishWords(text: string): string {
  return text.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function vocabulary(words: Partial<Record<PortraitId, string>>) {
  return (Object.keys(words) as PortraitId[]).map(id => ({
    id,
    terms: [id, ...words[id]!.split('|')].map(term => {
      const chinese = /\p{Script=Han}/u.test(term)
      return { chinese, text: chinese ? term : ' ' + englishWords(term) + ' ', length: term.length }
    }),
  }))
}

const objects = vocabulary(objectWords)
const skills = vocabulary(skillWords)
const allPortraits = [...objects, ...skills]
const categoryDefaults = new Map<string, PortraitId>([
  ['intellect', 'logic'], ['智力', 'logic'], ['psyche', 'intuition'], ['精神', 'intuition'],
  ['physique', 'endurance'], ['体格', 'endurance'], ['motorics', 'perception'], ['身手', 'perception'],
] as const)

function isPortraitId(id: string | undefined): id is PortraitId {
  return !!id && (Object.hasOwn(objectWords, id) || Object.hasOwn(skillWords, id))
}

function matchPortrait(input: string, entries: typeof objects): PortraitId | undefined {
  const text = input.normalize('NFKC')
  const english = ' ' + englishWords(text) + ' '
  let bestLength = 0
  let best: PortraitId | undefined
  for (const { id, terms } of entries) {
    for (const term of terms) {
      if (term.length < bestLength || !(term.chinese ? text : english).includes(term.text)) continue
      // Prefer the most specific phrase. Equally strong clues for different
      // portraits leave the decision to the next field or the parent persona.
      if (term.length === bestLength && id !== best) {
        best = undefined
      } else if (term.length > bestLength) {
        best = id
        bestLength = term.length
      }
    }
  }
  return best
}

interface PortraitPersona {
  id: string
  displayName?: string
  name?: string
  description?: string
  activationHints?: readonly string[]
  strengths?: readonly string[]
  category?: string
  visual?: { portrait?: string }
}

export function personaPortrait(persona: PortraitPersona): PortraitId {
  if (isPortraitId(persona.visual?.portrait)) return persona.visual.portrait
  if (isPortraitId(persona.id)) return persona.id
  for (const field of [persona.displayName, persona.name, persona.id, persona.description,
    ...(persona.activationHints ?? []), ...(persona.strengths ?? [])]) {
    if (!field) continue
    const matched = matchPortrait(field, allPortraits)
    if (matched) return matched
  }
  return categoryDefaults.get(persona.category?.trim().toLowerCase() ?? '') ?? 'intuition'
}

export function messagePortrait(message: VoiceMessage): PortraitId {
  if (message.guest) {
    const object = matchPortrait(message.guest.name, objects) ?? matchPortrait(message.guest.anchor, objects)
    if (object) return object
  }
  return personaPortrait({ id: message.voiceId, ...message.visual, visual: message.visual })
}
