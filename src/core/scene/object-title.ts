import { libraryItem } from './library'
import type { SceneObject } from './scene-object'

/** The given name, or the library name with a number when the scene has several of them. */
export function objectTitle(objects: readonly SceneObject[], object: SceneObject): string {
  const { name = '' } = object

  if (name.trim() !== '') {
    return name
  }

  const title = libraryItem(object.itemId)?.title ?? 'Object'

  const alike = objects.filter((other) => {
    return other.itemId === object.itemId
  })

  if (alike.length < 2) {
    return title
  }

  return `${title} ${String(alike.indexOf(object) + 1)}`
}
