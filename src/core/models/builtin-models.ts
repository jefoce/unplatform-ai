import type { BuiltinModel } from './model-schema'

/**
 * Built-in model archives published as release assets.
 * Every archive keeps the ONNX files and the LICENSE at its root.
 */
export const BUILTIN_MODELS = [
  {
    id: 'birefnet-lite',
    role: 'matting',
    tier: 'quality',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/birefnet-lite-de15b22.tar.zst',
    archiveBytes: 164_289_339,
    archiveSha256: '1bd9928564d311813ac5f7f4fdf3274ed2ad6de3b98be438e64ba931602e2b09',
    license: 'MIT',
    minFreeMemoryMb: 4096,
    mattingNormalization: 'imagenet',
    // onnx-community/BiRefNet_lite-ONNX preprocessor_config.json: 1024x1024
    // stretch, resample 2, ImageNet mean and std. The single channel output is
    // logits, the worker applies the sigmoid.
    mattingFit: 'stretch',
    mattingKernel: 'lanczos3',
  },
  {
    id: 'isnet-general-use',
    role: 'matting',
    tier: 'balanced',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/isnet-general-use-v0.0.0.tar.zst',
    archiveBytes: 164_015_130,
    archiveSha256: 'c401faa21e840e8d863178415792c06c4506142deac04d1c96f0e672000ee462',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2048,
    mattingNormalization: 'half',
    // rembg resizes the whole frame to the model square with Lanczos.
    // https://github.com/danielgatis/rembg/blob/main/rembg/sessions/base.py
    mattingFit: 'stretch',
    mattingKernel: 'lanczos3',
  },
  {
    id: 'realesr-anime6b',
    role: 'upscale',
    tier: 'anime',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/realesr-anime6b-d5377ec.tar.zst',
    archiveBytes: 16_624_110,
    archiveSha256: '824eb8f14a27ab5641f97ff8b0968b4b72ac1fcb5e22574e66e75a9c692f9bb5',
    license: 'BSD-3-Clause',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'realesr-x4v3',
    role: 'upscale',
    tier: 'fast',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/realesr-x4v3-c6a9717.tar.zst',
    archiveBytes: 4_535_150,
    archiveSha256: '1b90f9d1f4ebd7fd3489829ba4f4d3749242fdbaa3b3a0bffb717e2ec17b52b9',
    license: 'BSD-3-Clause',
    minFreeMemoryMb: 2048,
  },
  {
    id: 'sam2-base',
    role: 'segment',
    tier: 'balanced',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/sam2-base-bab1859.tar.zst',
    archiveBytes: 302_613_247,
    archiveSha256: 'c934d7a64e75943dfcf708bb50e328c271b64e53b270bef481e77b037b37d26c',
    license: 'Apache-2.0',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'sam2-tiny',
    role: 'segment',
    tier: 'fast',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/sam2-tiny-814a066.tar.zst',
    archiveBytes: 143_382_585,
    archiveSha256: '96f328c4ea9e7c2a807a97dd0275c56455f3cc13192542e22ecfdc01e45424a3',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2560,
  },
  {
    id: 'u2net',
    role: 'matting',
    tier: 'fast',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/u2net-v0.0.0.tar.zst',
    archiveBytes: 165_687_840,
    archiveSha256: 'a87d8ef07471599f71eaf4c7b7c062cdaa3929ad7562378dbfd7e2fdfc092981',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2048,
    mattingNormalization: 'imagenet',
    // rembg resizes the whole frame to the 320 square with Lanczos.
    // https://github.com/danielgatis/rembg/blob/main/rembg/sessions/base.py
    mattingFit: 'stretch',
    mattingKernel: 'lanczos3',
  },
] satisfies readonly BuiltinModel[]
