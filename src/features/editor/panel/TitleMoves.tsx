'use client'

import {
  type ClipTitle,
  TITLE_LOOPS,
  TITLE_MOVES,
  type TitleLoop,
  type TitleMove,
} from '@/core/editor/title-schema'

import { changeTitle, editTitle } from '../title/title-commands'
import { ChoiceRow } from './ChoiceRow'
import { secondsText } from './format-value'
import { PanelSection } from './PanelSection'
import { ValueSlider } from './ValueSlider'

const MOVE_LABELS = {
  none: 'None',
  fade: 'Fade',
  rise: 'Rise',
  drop: 'Drop',
  slide: 'Slide',
  pop: 'Pop',
  zoom: 'Zoom',
  blur: 'Blur',
  type: 'Typewriter',
  words: 'Word by word',
  wave: 'Letter by letter',
  spin: 'Spin',
} satisfies Record<TitleMove, string>

const LOOP_LABELS = {
  none: 'None',
  pulse: 'Pulse',
  float: 'Float',
  wave: 'Wave',
  shake: 'Shake',
  swing: 'Swing',
  flicker: 'Flicker',
  glitch: 'Glitch',
} satisfies Record<TitleLoop, string>

function handleIn(moveIn: TitleMove): void {
  editTitle((title) => {
    return { ...title, moveIn }
  })
}

function handleOut(moveOut: TitleMove): void {
  editTitle((title) => {
    return { ...title, moveOut }
  })
}

function handleLoop(loop: TitleLoop): void {
  editTitle((title) => {
    return { ...title, loop }
  })
}

function handleInSec(inSec: number): void {
  changeTitle((title) => {
    return { ...title, inSec }
  })
}

function handleOutSec(outSec: number): void {
  changeTitle((title) => {
    return { ...title, outSec }
  })
}

const TIME = { min: 0.1, max: 3, step: 0.1, format: secondsText }

interface TitleMovesProps {
  title: ClipTitle
}

/** How a title comes in, goes out, and what it does in between. */
export function TitleMoves(props: TitleMovesProps) {
  const { moveIn, moveOut, loop, inSec, outSec } = props.title

  return (
    <PanelSection title="Animation">
      <ChoiceRow
        label="In"
        options={TITLE_MOVES}
        labels={MOVE_LABELS}
        value={moveIn}
        onChange={handleIn}
      />
      {moveIn !== 'none' && (
        <ValueSlider label="In time" value={inSec} resetTo={0.6} onChange={handleInSec} {...TIME} />
      )}
      <ChoiceRow
        label="Out"
        options={TITLE_MOVES}
        labels={MOVE_LABELS}
        value={moveOut}
        onChange={handleOut}
      />
      {moveOut !== 'none' && (
        <ValueSlider
          label="Out time"
          value={outSec}
          resetTo={0.5}
          onChange={handleOutSec}
          {...TIME}
        />
      )}
      <ChoiceRow
        label="Loop"
        options={TITLE_LOOPS}
        labels={LOOP_LABELS}
        value={loop}
        onChange={handleLoop}
      />
    </PanelSection>
  )
}
