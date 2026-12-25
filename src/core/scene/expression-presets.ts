import { both, expression } from './expression-builder'
import type { ExpressionPreset } from './scene-preset'

/**
 * Tuned by eye on the scanned face. Only faces that look natural in a close-up are here.
 * Bigger ones are for the user to make with the dots and sliders.
 */
export const EXPRESSION_PRESETS: readonly ExpressionPreset[] = [
  expression(['neutral', 'Neutral'], {}),
  expression(['smile', 'Smile'], {
    ...both({ mouthSmile: 0.72, cheekSquint: 0.6, eyeSquint: 0.45, mouthUpperUp: 0.14 }),
    ...both({ mouthDimple: 0.2, browOuterUp: 0.1 }),
  }),
  expression(['grin', 'Big grin'], {
    ...both({ mouthSmile: 0.9, cheekSquint: 0.8, eyeSquint: 0.45, mouthUpperUp: 0.25 }),
    jawOpen: 0.08,
  }),
  expression(['laugh', 'Laugh'], {
    ...both({ mouthSmile: 0.9, cheekSquint: 0.9, eyeSquint: 0.7, eyeBlink: 0.2 }),
    ...both({ mouthUpperUp: 0.3 }),
    jawOpen: 0.24,
  }),
  expression(['smirk', 'Smirk'], {
    ...both({ eyeSquint: 0.4 }),
    mouthSmileLeft: 0.75,
    mouthDimpleLeft: 0.4,
    cheekSquintLeft: 0.6,
    mouthPressRight: 0.3,
    mouthLeft: 0.12,
    browOuterUpLeft: 0.4,
    browDownRight: 0.25,
  }),
  expression(['wink', 'Wink'], {
    ...both({ mouthSmile: 0.7, mouthUpperUp: 0.2 }),
    eyeBlinkRight: 1,
    cheekSquintRight: 0.9,
    eyeSquintRight: 0.6,
    browDownRight: 0.4,
    mouthSmileRight: 0.85,
    browOuterUpLeft: 0.4,
    cheekSquintLeft: 0.3,
  }),
  expression(['surprised', 'Surprised'], {
    ...both({ browOuterUp: 0.6, eyeWide: 0.5 }),
    browInnerUp: 0.6,
    jawOpen: 0.2,
    mouthRollLower: 0.25,
  }),
  expression(['afraid', 'Afraid'], {
    ...both({ eyeWide: 0.6, mouthStretch: 0.3, mouthFrown: 0.15, browDown: 0.25 }),
    browInnerUp: 0.8,
    jawOpen: 0.1,
  }),
  expression(['worried', 'Worried'], {
    ...both({ mouthFrown: 0.25, mouthPress: 0.3, browDown: 0.2, eyeSquint: 0.15 }),
    browInnerUp: 0.75,
  }),
  expression(['sad', 'Sad'], {
    ...both({ mouthFrown: 0.45, eyeLookDown: 0.4, eyeBlink: 0.15, browDown: 0.15 }),
    browInnerUp: 0.8,
    mouthShrugLower: 0.2,
  }),
  expression(['angry', 'Angry'], {
    ...both({ browDown: 0.9, eyeSquint: 0.5, mouthPress: 0.6, mouthFrown: 0.2, noseSneer: 0.25 }),
    jawForward: 0.15,
  }),
  expression(['doubtful', 'Doubtful'], {
    browOuterUpLeft: 0.8,
    browInnerUp: 0.2,
    browDownRight: 0.65,
    eyeSquintRight: 0.5,
    mouthPressRight: 0.4,
    mouthPressLeft: 0.3,
    mouthLeft: 0.18,
    mouthFrownRight: 0.15,
  }),
  expression(['thinking', 'Thinking'], {
    ...both({ eyeLookUp: 0.4, mouthPress: 0.4, browDown: 0.3, eyeSquint: 0.35 }),
    eyeLookOutLeft: 0.6,
    eyeLookInRight: 0.6,
    mouthLeft: 0.15,
  }),
  expression(['focused', 'Focused'], both({ browDown: 0.6, eyeSquint: 0.65, mouthPress: 0.5 })),
  expression(['tired', 'Tired'], {
    ...both({ eyeBlink: 0.42, mouthFrown: 0.15, eyeLookDown: 0.2 }),
    browInnerUp: 0.25,
    jawOpen: 0.03,
  }),
  expression(['closed-eyes', 'Eyes closed'], both({ eyeBlink: 1 })),
  expression(['kiss', 'Kiss'], {
    ...both({ eyeBlink: 0.3, eyeSquint: 0.3, browOuterUp: 0.2 }),
    browInnerUp: 0.2,
    mouthPucker: 0.85,
    mouthFunnel: 0.2,
  }),
]
