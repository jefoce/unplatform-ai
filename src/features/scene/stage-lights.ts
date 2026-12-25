import { clamp } from 'lodash-es'
import { DirectionalLight, HemisphereLight, MathUtils, type Scene, Vector3 } from 'three'

import type { CameraFraming } from '@/core/scene/camera-moves'
import { LIGHT_PRESETS, type LightBeam, type LightId } from '@/core/scene/scene-looks'

const MAX_BEAMS = 3
const LIGHT_DISTANCE = 40
const WIDEST_SHADOW = 22

/** The lights of the scene. They stand around the camera view, so a preset looks the same in every shot. */
export class StageLights {
  readonly #ambient = new HemisphereLight(0xffffff, 0x666666, 1)
  readonly #beams: DirectionalLight[]
  #light: LightId = 'day'

  constructor(scene: Scene) {
    this.#beams = Array.from({ length: MAX_BEAMS }, () => {
      return new DirectionalLight(0xffffff, 0)
    })

    for (const beam of this.#beams) {
      scene.add(beam, beam.target)
    }

    const [key] = this.#beams

    if (key) {
      key.castShadow = true
      key.shadow.mapSize.set(2048, 2048)
      key.shadow.camera.far = 90
      key.shadow.radius = 4
      key.shadow.bias = -0.0004
    }

    scene.add(this.#ambient)
  }

  /** Tiles have no floor to catch a shadow. */
  keepShadows(isOn: boolean): void {
    for (const beam of this.#beams) {
      beam.castShadow = beam.castShadow && isOn
    }
  }

  show(light: LightId): void {
    const { ambient, ambientIntensity, floor } = LIGHT_PRESETS[light]

    this.#light = light
    this.#ambient.color.set(ambient)
    this.#ambient.groundColor.set(ambient).lerp(this.#ambient.groundColor.clone().set(floor), 0.6)
    this.#ambient.intensity = ambientIntensity
  }

  /** Points every light at what the camera looks at. */
  aim(framing: CameraFraming): void {
    const { beams } = LIGHT_PRESETS[this.#light]

    for (const [index, light] of this.#beams.entries()) {
      const beam = beams[index]

      light.visible = Boolean(beam)

      if (beam) {
        this.#place(light, { beam, framing })
      }
    }

    this.#fitShadow(framing.distance)
  }

  #place(light: DirectionalLight, params: PlaceParams): void {
    const { beam, framing } = params
    const target = new Vector3(...framing.target)

    const direction = new Vector3().setFromSphericalCoords(
      LIGHT_DISTANCE,
      MathUtils.degToRad(90 - beam.elevationDeg),
      MathUtils.degToRad(framing.azimuthDeg + beam.azimuthDeg),
    )

    light.color.set(beam.color)
    light.intensity = beam.intensity
    light.target.position.copy(target)
    light.position.copy(target).add(direction)
  }

  /** A close shot gets a small, sharp shadow area, a wide one covers the street. */
  #fitShadow(distance: number): void {
    const key = this.#beams[0]
    const reach = clamp(distance * 1.5, 2.2, WIDEST_SHADOW)

    if (!key || key.shadow.camera.right === reach) {
      return
    }

    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.normalBias = (reach / WIDEST_SHADOW) * 0.06
  }

  dispose(): void {
    for (const beam of this.#beams) {
      beam.dispose()
    }
  }
}

interface PlaceParams {
  beam: LightBeam
  framing: CameraFraming
}
