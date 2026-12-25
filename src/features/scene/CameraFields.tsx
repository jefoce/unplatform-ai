'use client'

import type { CameraMove, CameraMoveKind } from '@/core/scene/camera-moves'
import { framingAt, type SceneDocument } from '@/core/scene/scene-document'

import { setFraming } from './camera-actions'
import { PanelSection } from './PanelSection'
import { PanelSlider } from './PanelSlider'
import { cameraMoment, editScene, useSceneStore } from './scene-store'

/** Half the height of a full-frame sensor, in millimeters. */
const HALF_SENSOR = 12
const DEG = Math.PI / 180

/** Largest useful amount of each move, in its own unit. */
const LIMITS = {
  static: 0,
  dolly: 5,
  truck: 5,
  pedestal: 3,
  crane: 5,
  pan: 120,
  tilt: 60,
  roll: 90,
  orbit: 360,
  zoom: 4,
  'dolly-zoom': 3,
} satisfies Record<CameraMoveKind, number>

const DEGREE_MOVES = ['pan', 'tilt', 'roll', 'orbit']

function lensOf(fovDeg: number): number {
  return Math.round(HALF_SENSOR / Math.tan((fovDeg / 2) * DEG))
}

function fovOf(lens: number): number {
  return (2 * Math.atan(HALF_SENSOR / lens)) / DEG
}

function amountText(move: CameraMove): string {
  const { kind, amount } = move

  if (DEGREE_MOVES.includes(kind)) {
    return `${String(Math.round(amount))}°`
  }

  if (kind === 'zoom') {
    return `${amount.toFixed(1)}×`
  }

  return `${amount.toFixed(1)} m`
}

function changeMove(change: Partial<CameraMove>): void {
  editScene('camera', (document) => {
    return { ...document, move: { ...document.move, ...change } }
  })
}

function handleAmount(amount: number): void {
  changeMove({ amount })
}

function handleShake(value: number): void {
  changeMove({ shake: value / 100 })
}

function handleLens(lens: number): void {
  const state = useSceneStore.getState()
  const framing = framingAt(state.document, cameraMoment(state))

  setFraming({ ...framing, fovDeg: fovOf(lens) })
}

interface CameraFieldsProps {
  document: SceneDocument
}

/** Fine control of the chosen move and the lens. */
export function CameraFields(props: CameraFieldsProps) {
  const { move, format } = props.document

  const fovDeg = useSceneStore((state) => {
    return framingAt(state.document, cameraMoment(state)).fovDeg
  })

  const isStill = format.mode === 'still'
  const limit = LIMITS[move.kind]
  const lens = lensOf(fovDeg)
  const shake = Math.round(move.shake * 100)
  const hasDegrees = DEGREE_MOVES.includes(move.kind)
  const step = hasDegrees ? 5 : 0.1
  const isZoom = move.kind === 'zoom'
  const least = isZoom ? 0.3 : -limit

  return (
    <PanelSection title="Adjust" layout="rows">
      {limit > 0 && (
        <PanelSlider
          label="Distance or angle"
          min={least}
          max={limit}
          step={step}
          value={move.amount}
          text={amountText(move)}
          onChange={handleAmount}
        />
      )}
      {!isStill && (
        <PanelSlider
          label="Hand shake"
          min={0}
          max={100}
          value={shake}
          text={`${String(shake)}%`}
          onChange={handleShake}
        />
      )}
      <PanelSlider
        label="Lens"
        min={16}
        max={135}
        value={lens}
        text={`${String(lens)} mm`}
        onChange={handleLens}
      />
    </PanelSection>
  )
}
