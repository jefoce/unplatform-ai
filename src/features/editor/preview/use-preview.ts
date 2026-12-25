'use client'

import { useCallback, useEffect, useRef } from 'react'
import { isNil, pick } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { previewSize } from '@/core/editor/preview-pieces'
import { pictureId } from '@/core/editor/rendered-project'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { messageOf } from '@/core/errors'
import { hasGradeEffects } from '@/core/grade/grade'

import { useEditorStore } from '../editor-store'
import { usePlaybackStore } from '../playback-store'
import { isPlayerReady } from './clip-player'
import { Compositor } from './compositor'
import { filmEngine } from './film-engine'
import type { FilmEngine } from './film-parts'
import { GradeTables } from './grade-tables'
import type { FrameSource, PictureFrame } from './picture-draw'
import { PlaybackEngine } from './playback-engine'
import { previewMemory } from './preview-memory'
import { finishedClipAt, playableVideos, usePreviewMemory } from './preview-memory-store'
import { SoundBoard } from './sound-board'
import { StillPictures } from './still-pictures'

function videoFrame(player: HTMLVideoElement | undefined): PictureFrame | null {
  if (isNil(player) || player.videoWidth === 0) {
    return null
  }

  return {
    image: player,
    size: { width: player.videoWidth, height: player.videoHeight },
    version: null,
    isHeld: !isPlayerReady(player),
  }
}

/** Engine for film and lens effects. Most projects have none and never load it. */
function filmFor(project: EditorProject, onReady: () => void): FilmEngine | null {
  const isUsed = project.clips.some(({ grade }) => {
    return !isNil(grade) && hasGradeEffects(grade)
  })

  if (!isUsed) {
    return null
  }

  return filmEngine(onReady)
}

/** Titles are drawn as large as the preview shows them. */
function previewProject(project: EditorProject): EditorProject {
  return { ...project, size: previewSize(project.size, usePreviewMemory.getState().mode) }
}

function currentProject(): EditorProject | null {
  return useEditorStore.getState().project
}

interface PreviewParts {
  engine: PlaybackEngine
  board: SoundBoard
}

function createPreview(
  canvas: HTMLCanvasElement,
  players: ReadonlyMap<string, HTMLVideoElement>,
): PreviewParts {
  const compositor = new Compositor(canvas)
  const board = new SoundBoard()

  const stills = new StillPictures(() => {
    engine.showStill()
  })

  const tables = new GradeTables(() => {
    engine.showStill()
  })

  const redraw = (): void => {
    engine.showStill()
  }

  const frameOf: FrameSource = (clip, frame) => {
    const project = currentProject()

    if (clip.kind === 'video') {
      return videoFrame(players.get(pictureId(clip.id)))
    }

    if (isNil(project)) {
      return null
    }

    return stills.frameOf(clip, { project: previewProject(project), frame })
  }

  /** A piece only takes over once its player has a picture. Until then the clips are drawn live. */
  const finishedAt = (timelineSec: number): EditorClip | null => {
    const fps = currentProject()?.fps ?? 1
    const piece = finishedClipAt(Math.floor(timelineSec * fps + 0.001))

    if (isNil(piece) || isNil(videoFrame(players.get(piece.id)))) {
      return null
    }

    return piece
  }

  const engine = new PlaybackEngine({
    getProject: currentProject,
    videosNear: (timelineSec) => {
      const project = currentProject()

      if (isNil(project)) {
        return []
      }

      return playableVideos(project, timelineSec)
    },
    players,
    board,
    onDraw: (timelineSec) => {
      const project = currentProject()

      if (!isNil(project)) {
        compositor.resize(previewSize(project.size, usePreviewMemory.getState().mode))

        compositor.render({
          project,
          timelineSec,
          frameOf,
          finished: finishedAt(timelineSec),
          tables,
          film: filmFor(project, redraw),
        })
      }
    },
    onTime: (timeSec) => {
      usePlaybackStore.getState().setTime(timeSec)
      previewMemory.setTime(timeSec)
    },
    onPlaying: (isPlaying) => {
      usePlaybackStore.getState().setPlaying(isPlaying)
      previewMemory.setPlaying(isPlaying)
    },
  })

  return { engine, board }
}

/** Owns the canvas, the players and the clock of the open project. */
export function usePreview(project: EditorProject) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const players = useRef(new Map<string, HTMLVideoElement>())

  const error = usePlaybackStore((state) => {
    return state.error
  })

  useEffect(() => {
    const canvas = canvasRef.current
    let parts: PreviewParts | null = null

    if (isNil(canvas)) {
      return
    }

    try {
      parts = createPreview(canvas, players.current)
      usePlaybackStore.getState().setEngine(parts.engine)
      parts.engine.scrub(usePlaybackStore.getState().timeSec)
    } catch (failure) {
      // Only the first draw can find out that WebGL is missing.
      usePlaybackStore.getState().setError(messageOf(failure))
    }

    return () => {
      parts?.engine.pause()
      parts?.board.close()
      usePlaybackStore.getState().setEngine(null)
      usePlaybackStore.getState().setError(null)
    }
  }, [project.id])

  const { mode, isEnabled, ready } = usePreviewMemory(
    useShallow((state) => {
      return pick(state, ['mode', 'isEnabled', 'ready'])
    }),
  )

  const isDragging = useEditorStore((state) => {
    return !isNil(state.base)
  })

  // A drag changes the picture on every move. The memory follows when it ends.
  useEffect(() => {
    if (!isDragging) {
      previewMemory.setProject(project)
    }
  }, [project, isDragging, mode, isEnabled])

  useEffect(() => {
    return () => {
      previewMemory.clear()
    }
  }, [project.id])

  // Every edit redraws a resting preview. A running one picks it up on its next frame.
  useEffect(() => {
    usePlaybackStore.getState().engine?.showStill()
  }, [project, ready])

  const setPlayer = useCallback((clipId: string, player: HTMLVideoElement | null) => {
    if (isNil(player)) {
      players.current.delete(clipId)
    } else {
      players.current.set(clipId, player)
    }
  }, [])

  const handleChange = useCallback(() => {
    usePlaybackStore.getState().engine?.showStill()
  }, [])

  return { canvasRef, error, setPlayer, handleChange }
}
