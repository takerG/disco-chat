import { createElement as h } from 'react'
import type { VoiceMessage } from '../message.js'
import { messagePortrait } from '../core/portraits.js'
import { portraitImages } from './portraits.js'

export function VoiceCard({ message }: { message: VoiceMessage }) {
  const visual = message.visual ?? {
    name: message.voiceId === 'logic' ? 'Logic' : message.voiceId,
    displayName: message.voiceId === 'logic' ? '逻辑思维' : message.voiceId,
    color: '#638EBD',
  }
  const appearance = message.appearance ?? {}
  const skillTitle = visual.name === visual.displayName
    ? visual.name : visual.name + ' · ' + visual.displayName
  const title = message.guest ? message.guest.name + ' · ' + visual.displayName : skillTitle
  const portraitSize = appearance.compactMode ? 32 : 52
  const portraitStyle = { width: portraitSize, height: portraitSize, borderRadius: 4, flexShrink: 0 }
  const language = message.locale && message.locale !== 'auto' ? message.locale : globalThis.navigator?.language
  const english = language?.toLowerCase().startsWith('en') ?? false
  const checkType = message.check.type === 'active'
    ? (english ? 'Active check' : '主动检定') : (english ? 'Passive check' : '被动检定')
  const result = message.check.success ? (english ? 'Success' : '成功') : (english ? 'Failure' : '失败')
  const score = appearance.showScore && message.check.score !== undefined
    ? ' · ' + message.check.score.toFixed(2) : ''
  return h('article', {
    'data-inner-voice': message.voiceId, 'data-message-id': message.id, 'aria-label': title,
    style: {
      display: 'flex', alignItems: 'flex-start', gap: appearance.compactMode ? 8 : 12,
      minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', color: 'inherit',
      borderInlineStart: '3px solid ' + visual.color,
      padding: appearance.compactMode ? '6px 10px' : '10px 14px',
    },
  }, appearance.showPortrait === false ? null
    : h('img', { src: portraitImages[messagePortrait(message)], alt: '', style: portraitStyle }),
  h('div', { style: { minWidth: 0, overflowWrap: 'anywhere' } },
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
      h('strong', null, title),
      appearance.showCheckResult === false ? null
        : h('small', { style: { opacity: 0.78 } }, checkType + ' · ' + result + score)),
    h('p', { 'data-inner-voice-content': '', style: { margin: '4px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.5 } }, message.content)))
}
