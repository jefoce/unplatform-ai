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
    providers: { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/birefnet-lite-de15b22.tar.zst',
    archiveBytes: 164_289_347,
    extractedBytes: 224_006_175,
    archiveSha256: 'd3836730acf6407acbf23fb972660fb1714950e4ece4ab53fd0d74898814b6a2',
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
    id: 'ddcolor-tiny',
    role: 'restore',
    tier: 'colorize',
    // The compiled-model store could not be reused across engine processes here,
    // so the slow cold CoreML build stays off and the measured cpu half runs.
    providers: { darwin: { provider: 'cpu' } },
    // edgetools/ddcolor at 4755ae9
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/ddcolor-tiny-4755ae9.tar.zst',
    archiveBytes: 101_079_826,
    extractedBytes: 135_454_682,
    archiveSha256: 'd91458efa79ac054cb0abfe6310d7ce7019d16c3102eb36882ad41d28ca7ac72',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2048,
  },
  {
    id: 'depth-anything-3-small',
    role: 'depth',
    // onnx-community/depth-anything-v3-small at 0b6a7f3
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/depth-anything-3-small-0b6a7f3.tar.zst',
    archiveBytes: 97_129_454,
    extractedBytes: 105_353_435,
    archiveSha256: '74c88459ec8e90491a4c5d3ab88dcce359266dd840f3fcc0b53583831765d19f',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2048,
    // DA3 outputs metric distance, so the engine inverts it to 1 = nearest.
    depthMode: 'metric',
    // Unverified: the pack ships no preprocessor_config.json. These values come
    // from the measured rank-5 pixel_values input (batch_size, num_images, 3,
    // height, width) and the V2-era defaults, so confirm them at packaging time.
    depthInput: {
      size: 518,
      divisor: 14,
      mean: [0.485, 0.456, 0.406],
      std: [0.229, 0.224, 0.225],
      resample: 3,
    },
  },
  {
    id: 'gfpgan-1-4',
    role: 'restore',
    tier: 'faces',
    // CoreML MLProgram built once into the app cache: 75 ms against 383 ms on cpu.
    providers: { darwin: { provider: 'coreml', mlProgram: true } },
    // neurobytemind/GFPGANv1.4.onnx at e3fd467
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/gfpgan-1-4-e3fd467.tar.zst',
    archiveBytes: 314_702_475,
    extractedBytes: 340_294_624,
    archiveSha256: '6ecb75a755ab665200f3379d3821c86b7312aa2e956ddac0027cc0597980ac17',
    license: 'Apache-2.0',
    // The first link is the GFPGAN LICENSE, which carries the Apache and NVIDIA terms.
    licenseNotice: {
      text: 'Faces uses weights under non-commercial terms (NVIDIA StyleGAN2). By downloading you accept them.',
      links: [
        'https://github.com/TencentARC/GFPGAN/blob/master/LICENSE',
        'https://github.com/NVlabs/stylegan2/blob/master/LICENSE.txt',
      ],
    },
    minFreeMemoryMb: 3072,
  },
  {
    id: 'isnet-general-use',
    role: 'matting',
    tier: 'balanced',
    // A single frame stays on the cheaper cpu half. A video job crosses over to CoreML.
    providers: {
      darwin: { provider: 'cpu', videoProvider: 'coreml' },
      win32: { provider: 'dml' },
    },
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/isnet-general-use-v0.0.0.tar.zst',
    archiveBytes: 164_015_130,
    extractedBytes: 178_658_288,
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
    id: 'lama-fp32',
    role: 'clean_up',
    tier: 'quality',
    // Carve/LaMa-ONNX at c3c0c9e
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/lama-fp32-c3c0c9e.tar.zst',
    archiveBytes: 189_677_926,
    extractedBytes: 208_055_096,
    archiveSha256: '7af3db3fd96310846dc52f4c13d6c2972060c30f7f54eeace72d5258d352d0cd',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2048,
  },
  {
    id: 'migan-512',
    role: 'clean_up',
    tier: 'fast',
    // edgetools/migan at 9d6739f
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/migan-512-9d6739f.tar.zst',
    archiveBytes: 24_518_194,
    extractedBytes: 28_080_268,
    archiveSha256: '13da715135aa68effca7aee26b707f07b3ed67ace8e87f44dbb33c06b1842789',
    license: 'MIT',
    minFreeMemoryMb: 1024,
  },
  {
    id: 'nafnet-sidd',
    role: 'restore',
    tier: 'denoise',
    // mlboydaisuke/NAFNet-SIDD-width32-OpenVINO at ccea658
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/nafnet-sidd-ccea658.tar.zst',
    archiveBytes: 58_856_186,
    extractedBytes: 123_973_955,
    archiveSha256: 'fdeb327b2def57365bfb3a0679510b29e44d77fc08b87e433f85906e15fce49e',
    license: 'MIT',
    minFreeMemoryMb: 2048,
  },
  {
    id: 'realesr-anime6b',
    role: 'upscale',
    tier: 'anime',
    providers: { win32: { provider: 'dml' } },
    // RekluzLabs/realesrgan_anime6b.onnx at d5377ec
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/realesr-anime6b-d5377ec.tar.zst',
    archiveBytes: 16_624_110,
    extractedBytes: 18_353_929,
    archiveSha256: '824eb8f14a27ab5641f97ff8b0968b4b72ac1fcb5e22574e66e75a9c692f9bb5',
    license: 'BSD-3-Clause',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'realesr-x4v3',
    role: 'upscale',
    tier: 'fast',
    // CoreML is faster on this small model without the MLProgram build.
    providers: { darwin: { provider: 'coreml' }, win32: { provider: 'dml' } },
    // CoderViking/realesr-general-x4v3-onnx at c6a9717
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/realesr-x4v3-c6a9717.tar.zst',
    archiveBytes: 4_535_029,
    extractedBytes: 4_867_877,
    archiveSha256: '1ca861192fd7d651906e6d8fc03c6c513084e8914063ef481fae38e96c238598',
    license: 'BSD-3-Clause',
    minFreeMemoryMb: 2048,
  },
  {
    id: 'rife-4',
    role: 'interpolate',
    providers: { darwin: { provider: 'cpu' } },
    // FuryTMP/RIFE_v4.9 at d30537a
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/rife-4-d30537a.tar.zst',
    archiveBytes: 19_777_901,
    extractedBytes: 21_368_743,
    archiveSha256: '2b8e22032e56b8a5f6c47eb5b4c587ceb34c732c188a198774b9fc33c14c15b5',
    license: 'MIT',
    minFreeMemoryMb: 2048,
  },
  {
    id: 'sam2-base',
    role: 'segment',
    tier: 'balanced',
    providers: { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/sam2-base-bab1859.tar.zst',
    archiveBytes: 302_607_926,
    extractedBytes: 327_630_934,
    archiveSha256: '8940dce23f9b7749679c389661c03fa3ca22ae3233d583a777388d54757f9282',
    license: 'Apache-2.0',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'sam2-tiny',
    role: 'segment',
    tier: 'fast',
    providers: { darwin: { provider: 'cpu' }, win32: { provider: 'dml' } },
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/sam2-tiny-814a066.tar.zst',
    archiveBytes: 143_390_098,
    extractedBytes: 155_620_704,
    archiveSha256: '781a612ad267d3cd605cbb590e87416aeda233908000e325e1b3d7dab898f723',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2560,
  },
  {
    id: 'u2net',
    role: 'matting',
    tier: 'fast',
    // A single frame stays on the cheaper cpu half. A video job crosses over to CoreML.
    providers: {
      darwin: { provider: 'cpu', videoProvider: 'coreml' },
      win32: { provider: 'dml' },
    },
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/u2net-v0.0.0.tar.zst',
    archiveBytes: 165_683_607,
    extractedBytes: 176_007_921,
    archiveSha256: 'e46bda52bbc060c2dfef94420e08862343a196e6545bbf96ff7619f0987bacd0',
    license: 'Apache-2.0',
    minFreeMemoryMb: 2048,
    mattingNormalization: 'imagenet',
    // rembg resizes the whole frame to the 320 square with Lanczos.
    // https://github.com/danielgatis/rembg/blob/main/rembg/sessions/base.py
    mattingFit: 'stretch',
    mattingKernel: 'lanczos3',
  },
  {
    id: 'upscale-quality',
    role: 'upscale',
    tier: 'quality',
    // CoreML MLProgram built once into the app cache: 80 ms against 1184 ms on cpu.
    providers: { darwin: { provider: 'coreml', mlProgram: true }, win32: { provider: 'dml' } },
    // darktable-org/upscale-realplksr-onnx at 0bb636e
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/upscale-quality-0bb636e.tar.zst',
    archiveBytes: 27_490_969,
    extractedBytes: 29_712_088,
    archiveSha256: '307f3d2a12295423bd5da3df0b38720e60322e1a206a3efe70a0424e6ee85572',
    license: 'MIT',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'yunet',
    role: 'face_detect',
    providers: { darwin: { provider: 'cpu' } },
    // OpenCV Zoo face_detection_yunet, re-hosted by pollen-robotics at cae5105
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/yunet-cae5105.tar.zst',
    archiveBytes: 205_654,
    extractedBytes: 242_869,
    archiveSha256: '6db0ddd025b6116ad1cc0566eb383e0ee3bb66a1d26ce431c24fa95b4b6ec7a6',
    license: 'MIT',
    minFreeMemoryMb: 512,
  },
] satisfies readonly BuiltinModel[]
