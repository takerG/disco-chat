import { createElement as h } from 'react'
import type { VoiceMessage } from '../message.js'
import logicPortrait from '../../assets/portraits/logic.jpg'

const portraits: Readonly<Record<string, string>> = { logic: logicPortrait }

export function VoiceCard({ message }: { message: VoiceMessage }) {
  const visual = message.visual ?? {
    name: message.voiceId === 'logic' ? 'Logic' : message.voiceId,
    displayName: message.voiceId === 'logic' ? '逻辑' : message.voiceId,
    color: '#638EBD',
  }
  const appearance = message.appearance ?? {}
  const title = visual.name === visual.displayName
    ? visual.name : visual.name + ' · ' + visual.displayName
  const portrait = portraits[visual.portrait ?? message.voiceId]
  const portraitSize = appearance.compactMode ? 32 : 52
  const portraitStyle = { width: portraitSize, height: portraitSize, borderRadius: 4, flexShrink: 0 }
  const checkType = message.check.type === 'active' ? '主动检定' : '被动检定'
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
  }, appearance.showPortrait === false ? null : portrait
    ? h('img', { src: portrait, alt: '', style: portraitStyle })
    : h('span', { 'aria-hidden': true, style: { ...portraitStyle, display: 'grid',
      placeItems: 'center', backgroundColor: visual.color, color: '#13151a' } }, visual.name.slice(0, 1)),
  h('div', { style: { minWidth: 0, overflowWrap: 'anywhere' } },
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
      h('strong', null, title),
      appearance.showCheckResult === false ? null
        : h('small', { style: { opacity: 0.78 } }, checkType + (message.check.success ? ' · 成功' : ' · 失败') + score)),
    h('p', { 'data-inner-voice-content': '', style: { margin: '4px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.5 } }, message.content)))
}
