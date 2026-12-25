import { CreateSceneButton } from './CreateSceneButton'
import { NewSceneOptions } from './NewSceneOptions'

/** One short row in the glass and chips of the Image bar. */
export function SceneNewBar() {
  return (
    <div
      data-scene-new-bar
      className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
    >
      <div
        className="pointer-events-auto max-w-full rounded-panel glass p-1 shadow-prompt [--inset:0.25rem] [--r-outer:var(--radius-panel)]"
        data-glass-refract
      >
        <div className="flex items-center gap-2 concentric glass-control p-2">
          <NewSceneOptions />
          <CreateSceneButton />
        </div>
      </div>
    </div>
  )
}
