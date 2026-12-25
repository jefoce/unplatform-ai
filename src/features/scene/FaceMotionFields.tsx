'use client'

import { type CharacterBody, FACE_LOOPS, type FaceLoop } from '@/core/scene/character-body'
import { cn } from '@/lib/cn'

import { PanelSection } from './PanelSection'
import { editBody } from './scene-actions'
import { useSceneStore } from './scene-store'
import { ToggleRow } from './ToggleRow'

const LABELS = {
  none: 'Still',
  talk: 'Talk',
  laugh: 'Laugh',
  sob: 'Sob',
  chew: 'Chew',
  dart: 'Glance',
} satisfies Record<FaceLoop, string>

function handleLife(isAlive: boolean): void {
  editBody((body) => {
    return { ...body, isAlive }
  })
}

function handleBlink(isBlinking: boolean): void {
  editBody((body) => {
    return { ...body, isBlinking }
  })
}

interface FaceMotionFieldsProps {
  body: CharacterBody
}

/** Motion for the whole clip, on top of the expression. */
export function FaceMotionFields(props: FaceMotionFieldsProps) {
  const { faceLoop, isBlinking, isAlive = true } = props.body

  return (
    <PanelSection title="Live motion" layout="rows">
      <div role="radiogroup" aria-label="Live motion" className="mb-2 grid grid-cols-3 gap-1">
        {FACE_LOOPS.map((loop) => {
          const isActive = loop === faceLoop

          const handlePick = () => {
            editBody((body) => {
              return { ...body, faceLoop: loop }
            })

            useSceneStore.setState({ isPlaying: loop !== 'none' })
          }

          return (
            <button
              key={loop}
              type="button"
              role="radio"
              aria-checked={isActive}
              onClick={handlePick}
              className={cn(
                'h-8 rounded-control bg-hover text-xs font-semibold text-fg-2 transition hover:bg-hover-strong hover:text-fg focus-visible:bg-hover-strong',
                isActive && 'bg-accent/15 text-accent hover:bg-accent/15 hover:text-accent',
              )}
            >
              {LABELS[loop]}
            </button>
          )
        })}
      </div>
      <ToggleRow label="Blink" isOn={isBlinking} onChange={handleBlink} />
      <ToggleRow label="Breathe and move softly" isOn={isAlive} onChange={handleLife} />
    </PanelSection>
  )
}
