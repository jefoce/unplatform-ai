import sharp from 'sharp'

import type { SceneDocument } from '../../src/core/scene/scene-document'
import type { SceneSettings } from '../../src/core/scene/scene-settings'
import { SCENE_TEMPLATES } from '../../src/core/scene/scene-templates'
import type { UploadItem } from '../../src/core/schemas/upload-item'

export function documentOf(templateId: string): SceneDocument {
  const template = SCENE_TEMPLATES.find((item) => {
    return item.id === templateId
  })

  if (!template) {
    throw new Error(`No template ${templateId}`)
  }

  return {
    look: 'clay',
    light: 'day',
    format: { seconds: 5, aspect: '16:9', mode: 'clip' },
    framing: template.framing,
    move: { kind: 'dolly', amount: 0.6, ease: 'linear', shake: 0 },
    objects: template.objects,
  }
}

export function settingsOf(document: SceneDocument): SceneSettings {
  return { look: 3, document, output: 'grey', shot: { kind: 'still', at: 0 } }
}

/** A picture as the app stores it, named by the settings that drew it. */
export async function pictureOf(shade: number, settings: SceneSettings): Promise<UploadItem> {
  const { storeSceneStill } = await import('../../src/server/services/scene-renders')
  const { sceneHash } = await import('../../src/server/services/scenes')
  const background = { r: shade, g: 90, b: 120 }
  const image = sharp({ create: { width: 1280, height: 720, channels: 3, background } })

  const bytes = await image.png().toBuffer()

  return storeSceneStill({ bytes, title: 'Shot', hash: sceneHash(settings) })
}
