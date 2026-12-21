'use client'

import { isNil } from 'lodash-es'

import { thumbUrl } from '@/lib/api/media-urls'
import { MediaStage, type StageBackdrop } from '@/ui/MediaStage'

import { EditStage } from './EditStage'
import { findAreaAt } from './mask-area-hit'
import { isMaskEditorReady, type MaskEditorState } from './mask-editor-state'
import { CLEAN_UP_TINT, TINT } from './mask-raster'
import { MaskCanvas } from './MaskCanvas'
import { MaskEditorOverlays } from './MaskEditorOverlays'
import type { MaskDropRefParams } from './use-stage-drop'

interface MaskEditStageProps {
  editor: MaskEditorState
  onDropRef: (params: MaskDropRefParams) => void
  onDelete: (id: string) => void
}

/**
 * Stage section of the mask editor, image box plus mask canvas and areas.
 */
export function MaskEditStage(props: MaskEditStageProps) {
  const { editor } = props

  const handleFindArea = (fractionX: number, fractionY: number): string | null => {
    return findAreaAt({
      areas: editor.areas,
      activeId: editor.activeAreaId,
      activeMask: editor.mask,
      width: editor.width,
      height: editor.height,
      fractionX,
      fractionY,
    })
  }

  let backdrop: StageBackdrop = { kind: 'gradient', seed: editor.src }

  if (!isNil(editor.backdropRef)) {
    backdrop = { kind: 'image', src: thumbUrl({ ref: editor.backdropRef, w: 64, isBlurred: true }) }
  }

  const tint = editor.mode === 'clean-up' ? CLEAN_UP_TINT : TINT
  const isBrushCursor = editor.tool === 'brush' || editor.tool === 'erase'

  return (
    <div className="relative flex size-full min-h-0">
      <MediaStage backdrop={backdrop}>
        <EditStage
          imageSrc={editor.src}
          resetKey={editor.versionId ?? editor.src}
          width={editor.width}
          height={editor.height}
          brush={{ radius: editor.radius, hardness: editor.hardness }}
          hasAlpha={editor.hasAlpha}
          isBrushCursor={isBrushCursor}
          isPanMode={editor.isPanMode}
          isFileDropEnabled={editor.mode !== 'clean-up'}
          findAreaAt={handleFindArea}
          onDropRef={props.onDropRef}
        >
          <MaskCanvas
            width={editor.width}
            height={editor.height}
            isReady={isMaskEditorReady(editor)}
            mask={editor.mask}
            radius={editor.radius}
            hardness={editor.hardness}
            tool={editor.tool}
            isSegmentAllowed={editor.toolAccess.isToolAllowed('segment')}
            tint={tint}
            isPanMode={editor.isPanMode}
            redrawKey={editor.redrawKey}
            boxPreview={editor.boxPreview}
            onStrokeMask={editor.onStrokeMask}
            onSegmentPoint={editor.onSegmentPoint}
            onSegmentBox={editor.onSegmentBox}
            onBoxPreview={editor.onBoxPreview}
          />
          <MaskEditorOverlays editor={editor} onDelete={props.onDelete} />
        </EditStage>
      </MediaStage>
    </div>
  )
}
