import { isNil } from 'lodash-es'

import type { MlxLayout, MlxModelKind, MlxRuntime } from './mlx-layouts'
import type { RepoFacts } from './repo-facts'

interface BaseModel {
  title: string
  runtime: MlxRuntime
  kind: MlxModelKind
}

/**
 * Original models the bundled packages load, beyond the layouts with their own rules.
 * The keys are the `base_model` tags of a repo, in lower case.
 * https://github.com/mflux-community/mflux/blob/v.0.25.0/src/mflux/models/common/config
 * https://github.com/lpalbou/mlx-gen/tree/v0.41.1/src/mflux/models/common/config
 */
const BASE_MODELS: Readonly<Record<string, BaseModel>> = {
  'baidu/ernie-image': image('ERNIE-Image'),
  'baidu/ernie-image-turbo': image('ERNIE-Image Turbo'),
  'black-forest-labs/flux.1-dev': image('FLUX.1 dev'),
  'black-forest-labs/flux.1-kontext-dev': image('FLUX.1 Kontext'),
  'black-forest-labs/flux.1-krea-dev': image('FLUX.1 Krea'),
  'black-forest-labs/flux.1-schnell': image('FLUX.1 schnell'),
  'boogu/boogu-image-0.1-turbo': image('Boogu Image'),
  'briaai/fibo': image('FIBO'),
  'briaai/fibo-2.0-dev': image('FIBO 2'),
  'briaai/fibo-2.0-edit-turbo': image('FIBO 2 Edit'),
  'briaai/fibo-edit': image('FIBO Edit'),
  'briaai/fibo-lite': image('FIBO Lite'),
  'carlofkl/dreamlite-base': image('DreamLite'),
  'carlofkl/dreamlite-mobile': image('DreamLite Mobile'),
  'circlestone-labs/anima': image('Anima'),
  'comfy-org/lens': image('Lens'),
  'ideogram-ai/ideogram-4-fp8': image('Ideogram 4'),
  'inclusionai/ming-image-0.1-design': image('Ming-Image'),
  'openmoss-team/moss-image-base': image('MOSS-Image'),
  'openmoss-team/moss-image-sft': image('MOSS-Image'),
  'sensenova/sensenova-u1.5-8b-mot': image('SenseNova U1.5'),
  'speridlabs/iris-3b': image('Iris'),
  'wan-ai/wan2.2-i2v-a14b-diffusers': video('Wan 2.2 image to video'),
  'wan-ai/wan2.2-t2v-a14b-diffusers': video('Wan 2.2 text to video'),
  'wan-ai/wan2.2-ti2v-5b-diffusers': video('Wan 2.2 5B'),
}

const BASE_TAG_PATTERN = /^base_model:(?:[a-z]+:)?([^:]+\/[^:]+)$/

/** Original models a repo names in its `base_model` tags. */
export function baseNamesOf(facts: RepoFacts): string[] {
  return facts.tags.flatMap((tag) => {
    const name = BASE_TAG_PATTERN.exec(tag)?.[1]

    if (isNil(name)) {
      return []
    }

    return [name]
  })
}

/** Layout for a repo saved by mflux or MLX-Gen from a model they know. */
export function baseModelLayout(facts: RepoFacts): MlxLayout | null {
  for (const name of baseNamesOf(facts)) {
    const base = BASE_MODELS[name.toLowerCase()]

    if (!isNil(base)) {
      return {
        id: base.runtime,
        defaultBase: name,
        ...base,
        modelType: null,
        parts: [
          { part: 'transformer', path: /^(?:transformer|unet)\/\d+\.safetensors$/ },
          // MLX-Gen can keep the encoder as published, so only the transformer proves the save.
          { part: 'text encoder', path: /^(?:text_encoder|mllm)\/[^/]+\.safetensors$/ },
        ],
        tensors: [],
        isStaged: false,
      }
    }
  }

  return null
}

function image(title: string): BaseModel {
  return { title, runtime: 'mflux', kind: 'image' }
}

function video(title: string): BaseModel {
  return { title, runtime: 'mlx-gen', kind: 'video' }
}
