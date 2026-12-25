import { isNil } from 'lodash-es'

import { type ClipMask, MASK_FEATHER, MASK_SHAPES } from '@/core/editor/clip-mask'
import { clipGrade } from '@/core/editor/looks'
import type { ClipPicture } from '@/core/editor/picture'
import type { EditorClip } from '@/core/editor/types'

import type { Uniforms } from './gl-program'
import { WARM_LIGHT, WHITE_LIGHT } from './picture-draw'

export function setGrade(uniforms: Uniforms, clip: EditorClip): void {
  const { adjust, look, lookAmount } = clipGrade(clip)

  uniforms.colors('uGain', [...adjust.gain, ...look.gain])
  uniforms.colors('uLift', [...adjust.lift, ...look.lift])
  uniforms.colors('uGamma', [...adjust.gamma, ...look.gamma])
  uniforms.numbers('uSaturation', [adjust.saturation, look.saturation])
  uniforms.number('uLook', lookAmount)
}

export function setMask(uniforms: Uniforms, mask: ClipMask | null): void {
  if (isNil(mask)) {
    uniforms.number('uMaskShape', -1)

    return
  }

  uniforms.number('uMaskShape', MASK_SHAPES.indexOf(mask.shape))
  uniforms.pair('uMaskPlace', [mask.x, mask.y])
  uniforms.pair('uMaskSize', [mask.width, mask.height])
  uniforms.number('uMaskTurn', (mask.turn * Math.PI) / 180)
  uniforms.number('uMaskRound', mask.round / 100)
  uniforms.number('uMaskSoft', (mask.feather / 100) * MASK_FEATHER)
  uniforms.number('uMaskInvert', Number(mask.isInverted))
}

export function setEffects(uniforms: Uniforms, picture: ClipPicture): void {
  const { values, isWarm } = picture
  const light = isWarm ? WARM_LIGHT : WHITE_LIGHT

  uniforms.pair('uBlur', [picture.blurX, picture.blurY])
  uniforms.number('uEdge', values.edgeSigma)
  uniforms.number('uHalation', values.halation)
  uniforms.number('uMirror', Number(values.isMirrored))
  uniforms.number('uBars', values.bars)
  uniforms.colors('uLight', light)
  uniforms.number('uGlow', values.glowSigma)
  uniforms.number('uGlowMix', values.glowMix)
  uniforms.number('uSharpen', values.sharpen)
  uniforms.number('uSplit', picture.split)
  uniforms.number('uVignette', values.vignetteAngle)
  uniforms.number('uScan', values.scanlines)
  uniforms.number('uGrain', values.grain)
  uniforms.number('uBlock', values.pixelBlock)
}
