import { useEditorStore } from './editor-store'

/** Goes up whenever another project opens. The same one opened again is a new visit. */
let visit = 0

useEditorStore.subscribe((state, before) => {
  if (state.project?.id !== before.project?.id) {
    visit += 1
  }
})

/**
 * Call it at the click, before slow work. The answer tells whether the project is still open
 * and was not left meanwhile.
 */
export function projectVisit(): () => boolean {
  const started = visit

  return () => {
    return visit === started
  }
}
