'use client'

import { perform, type Performance } from '@/core/scene/performances'

import { PanelSection } from './PanelSection'
import { performanceCover } from './performance-cover'
import { editBody } from './scene-actions'
import { useSceneStore } from './scene-store'
import { SceneTile } from './SceneTile'

function startPerformance(performance: Performance): void {
  const { at, document } = useSceneStore.getState()

  editBody((body) => {
    return perform({ body, performance, at, clipSeconds: document.format.seconds })
  })

  useSceneStore.setState({ isPlaying: true })
}

interface PerformanceTilesProps {
  title: string
  performances: readonly Performance[]
}

/** Ready acting for face, eyes and head together. It becomes keys the user can change. */
export function PerformanceTiles(props: PerformanceTilesProps) {
  const { title, performances } = props

  return (
    <PanelSection title={title}>
      {performances.map((performance) => {
        const handlePick = () => {
          startPerformance(performance)
        }

        return (
          <SceneTile
            key={performance.id}
            title={performance.title}
            pictureId={`performance:${performance.id}`}
            source={performanceCover(performance)}
            onPick={handlePick}
          />
        )
      })}
    </PanelSection>
  )
}
