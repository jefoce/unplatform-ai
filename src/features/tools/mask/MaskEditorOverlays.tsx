import { isNil } from 'lodash-es'

import type { MaskEditorState } from './mask-editor-state'
import { MaskAreaLayer } from './MaskAreaLayer'
import { MaskMagicOutline } from './MaskMagicOutline'

interface MaskEditorOverlaysProps {
  editor: MaskEditorState
  onDelete: (id: string) => void
}

/**
 * Areas and the magic outline, shown only in mask mode.
 */
export function MaskEditorOverlays(props: MaskEditorOverlaysProps) {
  const { editor } = props

  if (editor.mode !== 'mask') {
    return null
  }

  return (
    <>
      <MaskAreaLayer
        areas={editor.areas}
        width={editor.width}
        height={editor.height}
        activeId={editor.activeAreaId}
        promptMaxChars={editor.promptMaxChars}
        onSelect={editor.onSelectArea}
        onUpdateRect={editor.onUpdateRect}
        onMoveArea={editor.onMoveArea}
        onDelete={props.onDelete}
        onSetShape={editor.onSetShape}
        onSetPrompt={editor.onSetPrompt}
        onSetVersion={editor.onSetVersion}
      />
      {!isNil(editor.magic) && (
        <MaskMagicOutline
          key={editor.magic.key}
          mask={editor.magic.mask}
          width={editor.width}
          height={editor.height}
          onDone={editor.onMagicDone}
        />
      )}
    </>
  )
}
