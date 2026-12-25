import type { SceneRecord } from '../schemas/scene-record'
import type { UploadItem } from '../schemas/upload-item'

/** A card with the file that shows it as it is now. Null when it changed since the last render. */
export interface SceneItem extends SceneRecord {
  currentUploadId: string | null
}

export interface SceneListResult {
  items: SceneItem[]
}

/** The saved card and its file, which now knows its scene. */
export interface SceneSaveResult {
  scene: SceneRecord
  upload: UploadItem
}

/** The file these exact settings already made, or null, and the hash a new file is named by. */
export interface SceneLookupResult {
  hash: string
  upload: UploadItem | null
}
