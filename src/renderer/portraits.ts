import type { PortraitId } from '../core/portraits.js'
import ambition from '../../assets/portraits/ambition.jpg'
import empathy from '../../assets/portraits/empathy.jpg'
import intuition from '../../assets/portraits/intuition.jpg'
import logic from '../../assets/portraits/logic.jpg'
import vigilance from '../../assets/portraits/vigilance.jpg'
import volition from '../../assets/portraits/volition.jpg'
import encyclopedia from '../../assets/portraits/encyclopedia.jpg'
import rhetoric from '../../assets/portraits/rhetoric.jpg'
import drama from '../../assets/portraits/drama.jpg'
import conceptualization from '../../assets/portraits/conceptualization.jpg'
import visualCalculus from '../../assets/portraits/visual-calculus.jpg'
import espritDeCorps from '../../assets/portraits/esprit-de-corps.jpg'
import suggestion from '../../assets/portraits/suggestion.jpg'
import endurance from '../../assets/portraits/endurance.jpg'
import painThreshold from '../../assets/portraits/pain-threshold.jpg'
import physicalInstrument from '../../assets/portraits/physical-instrument.jpg'
import electrochemistry from '../../assets/portraits/electrochemistry.jpg'
import shivers from '../../assets/portraits/shivers.jpg'
import handEyeCoordination from '../../assets/portraits/hand-eye-coordination.jpg'
import perception from '../../assets/portraits/perception.jpg'
import reactionSpeed from '../../assets/portraits/reaction-speed.jpg'
import savoirFaire from '../../assets/portraits/savoir-faire.jpg'
import interfacing from '../../assets/portraits/interfacing.jpg'
import composure from '../../assets/portraits/composure.jpg'
import objectBadge from '../../assets/portraits/object-badge.jpg'
import objectKey from '../../assets/portraits/object-key.jpg'
import objectLetter from '../../assets/portraits/object-letter.jpg'
import objectFridge from '../../assets/portraits/object-fridge.jpg'
import objectClock from '../../assets/portraits/object-clock.jpg'
import objectPhone from '../../assets/portraits/object-phone.jpg'
import objectClothing from '../../assets/portraits/object-clothing.jpg'
import objectTransit from '../../assets/portraits/object-transit.jpg'
import objectLight from '../../assets/portraits/object-light.jpg'

export const portraitImages: Record<PortraitId, string> = {
  ambition,
  empathy,
  intuition,
  logic,
  vigilance,
  volition,
  encyclopedia,
  rhetoric,
  drama,
  conceptualization,
  'visual-calculus': visualCalculus,
  'esprit-de-corps': espritDeCorps,
  suggestion,
  endurance,
  'pain-threshold': painThreshold,
  'physical-instrument': physicalInstrument,
  electrochemistry,
  shivers,
  'hand-eye-coordination': handEyeCoordination,
  perception,
  'reaction-speed': reactionSpeed,
  'savoir-faire': savoirFaire,
  interfacing,
  composure,
  'object-badge': objectBadge,
  'object-key': objectKey,
  'object-letter': objectLetter,
  'object-fridge': objectFridge,
  'object-clock': objectClock,
  'object-phone': objectPhone,
  'object-clothing': objectClothing,
  'object-transit': objectTransit,
  'object-light': objectLight,
}
