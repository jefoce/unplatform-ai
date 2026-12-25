import { isEmpty, isNil, map, uniqBy } from 'lodash-es'
import { toast } from 'sonner'

import { addCaptions } from '@/core/editor/caption-edits'
import { buildCues, captionChars, clipWords, type SpokenWord } from '@/core/editor/captions'
import { EDITOR_CLIP_CUES_MAX } from '@/core/editor/limits'
import { sizeProblem } from '@/core/editor/project-problem'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { fetchSpokenWords } from '@/lib/api/editor'

import { selectedIds, useEditorStore } from '../editor-store'
import { type LocalJobRun, runLocalJob } from '../local-models/local-job'
import { emptyClip } from '../new-items'

/** The picked clips with sound, else every clip with sound. */
export function captionTargets(project: EditorProject, pickedIds: string[]): EditorClip[] {
  const audible = project.clips.filter((clip) => {
    return clip.hasAudio
  })

  const picked = audible.filter((clip) => {
    return pickedIds.includes(clip.id)
  })

  if (isEmpty(picked)) {
    return audible
  }

  return picked
}

async function listenTo(clips: EditorClip[], run: LocalJobRun): Promise<Map<string, SpokenWord[]>> {
  const words = new Map<string, SpokenWord[]>()
  const sources = uniqBy(clips, 'sourceRef')

  for (const [index, { sourceRef }] of sources.entries()) {
    const found = await fetchSpokenWords(sourceRef, {
      signal: run.signal,
      onProgress: (percent) => {
        run.onProgress((index * 100 + percent) / sources.length)
      },
    })

    words.set(sourceRef, found)
  }

  return words
}

/**
 * Puts the words on the timeline as it is now. It may have changed while the model listened,
 * so clips are looked up again.
 */
function placeCaptions(spoken: Map<string, SpokenWord[]>, clipIds: string[]): void {
  const { project, edit, select } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const { fps } = project

  const words = project.clips.flatMap((clip) => {
    const known = spoken.get(clip.sourceRef)

    if (!clipIds.includes(clip.id) || isNil(known)) {
      return []
    }

    return clipWords(clip, { words: known, fps })
  })

  if (isEmpty(words)) {
    toast.info('No speech found')

    return
  }

  const startFrame = words.reduce((first, word) => {
    return Math.min(first, word.frame)
  }, Infinity)

  const all = buildCues(words, { fps, chars: captionChars(project.size), fromFrame: startFrame })
  const cues = all.slice(0, EDITOR_CLIP_CUES_MAX)
  const blank = emptyClip('title')
  const next = addCaptions({ project, cues, startFrame, blank })

  if (isNil(next)) {
    toast.error('No free video track, or the project is full')

    return
  }

  const problem = sizeProblem(next)

  if (!isNil(problem)) {
    toast.error(problem)

    return
  }

  edit(() => {
    return next
  })

  select(blank.id)
  useEditorStore.getState().setPanel('clip')
  toast.success(`Added ${cues.length} captions`)

  if (all.length > cues.length) {
    toast.info(`One clip holds ${EDITOR_CLIP_CUES_MAX} captions. The later ones were left out`)
  }
}

/** Listens to the clips on this computer and adds their words as one captions clip. */
export async function makeCaptions(): Promise<void> {
  const { project } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const clips = captionTargets(project, selectedIds())

  await runLocalJob({
    kind: 'captions',
    failText: 'Captions did not finish',
    run: async (run) => {
      const spoken = await listenTo(clips, run)

      // Another project may be open by now.
      if (useEditorStore.getState().project?.id === project.id) {
        placeCaptions(spoken, map(clips, 'id'))
      }
    },
  })
}
