import type { Vec3 } from './camera-moves'
import { ANIMAL_ITEMS } from './library-animals'
import { BUILDING_ITEMS, NATURE_ITEMS } from './library-places'
import { FURNITURE_ITEMS, PROP_ITEMS, VEHICLE_ITEMS } from './library-things'
import { part, person } from './part-builders'
import { type LibraryItem, type Shape, SHAPES } from './shapes'

/** The rigged character. The stage draws it from its own file, not from parts. */
export const MANNEQUIN_ID = 'mannequin'

export interface LibraryGroup {
  id: string
  title: string
  items: LibraryItem[]
}

const SHAPE_TITLES = {
  box: 'Box',
  sphere: 'Sphere',
  cylinder: 'Cylinder',
  cone: 'Cone',
  capsule: 'Capsule',
  pyramid: 'Pyramid',
  wedge: 'Ramp',
  torus: 'Ring',
} satisfies Record<Shape, string>

/** A capsule as wide as it is tall would be a ball. */
const SHAPE_SIZES: Partial<Record<Shape, Vec3>> = { capsule: [0.5, 1, 0.5] }

const SHAPE_ITEMS: LibraryItem[] = SHAPES.map((shape) => {
  return {
    id: shape,
    title: SHAPE_TITLES[shape],
    parts: [part([shape, [0, 0.5, 0], SHAPE_SIZES[shape] ?? [1, 1, 1]])],
  }
})

/** Everything the user can add, made of basic shapes only. */
export const LIBRARY: readonly LibraryGroup[] = [
  {
    id: 'shapes',
    title: 'Shapes',
    items: [
      ...SHAPE_ITEMS,
      { id: 'wall', title: 'Wall', parts: [part(['box', [0, 1.35, 0], [4, 2.7, 0.15]])] },
      { id: 'floor', title: 'Platform', parts: [part(['box', [0, 0.05, 0], [4, 0.1, 4]])] },
    ],
  },
  {
    id: 'people',
    title: 'People',
    items: [
      { id: MANNEQUIN_ID, title: 'Mannequin', parts: [] },
      { id: 'person', title: 'Simple person', parts: person() },
    ],
  },
  { id: 'animals', title: 'Animals', items: ANIMAL_ITEMS },
  { id: 'nature', title: 'Nature', items: NATURE_ITEMS },
  { id: 'buildings', title: 'Buildings', items: BUILDING_ITEMS },
  { id: 'vehicles', title: 'Vehicles', items: VEHICLE_ITEMS },
  { id: 'furniture', title: 'Furniture', items: FURNITURE_ITEMS },
  { id: 'props', title: 'Props', items: PROP_ITEMS },
]

const ITEMS_BY_ID = new Map(
  LIBRARY.flatMap((group) => {
    return group.items
  }).map((item) => {
    return [item.id, item]
  }),
)

export function libraryItem(id: string): LibraryItem | undefined {
  return ITEMS_BY_ID.get(id)
}
