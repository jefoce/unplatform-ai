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
    id: 'depth-anything-v2-small',
    role: 'depth',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/depth-anything-v2-small-4472b73.tar.zst',
    archiveBytes: 91_733_649,
    archiveSha256: '548de4fbcdfe68d279558efbb6851e86b90b04a341b796b3bcbfbf02f7ca7e08',
    license: 'apache-2.0',
    minFreeMemoryMb: 2048,
    // onnx-community/depth-anything-v2-small reports inverse depth, so near is high.
    // https://huggingface.co/onnx-community/depth-anything-v2-small
    depthMode: 'inverse',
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
    archiveBytes: 4_535_029,
    archiveSha256: '1ca861192fd7d651906e6d8fc03c6c513084e8914063ef481fae38e96c238598',
    license: 'BSD-3-Clause',
    minFreeMemoryMb: 2048,
  },
  {
    id: 'sam2-base',
    role: 'segment',
    tier: 'balanced',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/sam2-base-bab1859.tar.zst',
    archiveBytes: 302_607_926,
    archiveSha256: '8940dce23f9b7749679c389661c03fa3ca22ae3233d583a777388d54757f9282',
    license: 'Apache-2.0',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'sam2-tiny',
    role: 'segment',
    tier: 'fast',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/sam2-tiny-814a066.tar.zst',
    archiveBytes: 143_390_098,
    archiveSha256: '781a612ad267d3cd605cbb590e87416aeda233908000e325e1b3d7dab898f723',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2560,
  },
  {
    id: 'u2net',
    role: 'matting',
    tier: 'fast',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/u2net-v0.0.0.tar.zst',
    archiveBytes: 165_683_607,
    archiveSha256: 'e46bda52bbc060c2dfef94420e08862343a196e6545bbf96ff7619f0987bacd0',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2048,
    mattingNormalization: 'imagenet',
    // rembg resizes the whole frame to the 320 square with Lanczos.
    // https://github.com/danielgatis/rembg/blob/main/rembg/sessions/base.py
    mattingFit: 'stretch',
    mattingKernel: 'lanczos3',
  },
] satisfies readonly BuiltinModel[]
