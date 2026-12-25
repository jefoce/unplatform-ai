import { Box } from 'lucide-react'

export function SceneGalleryEmpty() {
  return (
    <div className="flex h-[60vh] flex-col items-center justify-center gap-2 text-center">
      <Box size={20} className="text-fg-2" aria-hidden />
      <p className="text-sm font-medium text-fg">No 3D scenes yet</p>
      <p className="max-w-80 text-xs text-fg-2">
        Pose people and objects, set the camera, and use the result as a reference for images and
        videos.
      </p>
    </div>
  )
}
