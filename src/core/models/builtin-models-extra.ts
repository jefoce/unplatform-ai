import type { BuiltinModel } from './model-schema'

/**
 * Built-in packs kept beside the main list to hold its file size.
 */
export const EXTRA_BUILTIN_MODELS: readonly BuiltinModel[] = [
  {
    id: 'sam2-tiny',
    name: 'SAM 2 Tiny',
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
    id: 'parakeet-tdt-v3',
    name: 'Captions (Parakeet v3)',
    role: 'speech',
    // Runs about 80 times faster than speech on a plain CPU, the default.
    // istupakov/parakeet-tdt-0.6b-v3-onnx at 14bad59, made from nvidia/parakeet-tdt-0.6b-v3
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/parakeet-tdt-v3-14bad59.tar.zst',
    archiveBytes: 502_240_804,
    extractedBytes: 660_181_891,
    archiveSha256: '03c4779cd9814874c02634d734f527e3b94938b650e2afeaec9c180b1532e7c1',
    license: 'CC-BY-4.0',
    minFreeMemoryMb: 3072,
  },
  {
    id: 'tiger-dnr',
    name: 'Split voice, music, effects (TIGER)',
    role: 'separate',
    // CoreML cannot compile this graph, so it stays on the CPU, the default.
    // audiojs/tiger-dnr at 65072a2, made from JusperLee/TIGER-DnR
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/tiger-dnr-65072a2.tar.zst',
    archiveBytes: 2_922_547,
    extractedBytes: 7_331_271,
    archiveSha256: 'cf2aa232864beb86c8db2a0c3ee788d1822e0a32515a49bac3e6ece84c2bf545',
    license: 'Apache-2.0',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'htdemucs-6s',
    name: 'Split song parts (Demucs)',
    role: 'separate',
    // CoreML cannot compile this graph, so it stays on the CPU, the default.
    // StemSplitio/htdemucs-6s-onnx at 49df9b6, made from facebookresearch/demucs
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/htdemucs-6s-49df9b6.tar.zst',
    archiveBytes: 107_583_389,
    extractedBytes: 136_430_708,
    archiveSha256: 'e2c5ff581f4c18d3bf7df676490161145403ce286a0e0968cd69b1ed344d1f24',
    license: 'MIT',
    minFreeMemoryMb: 4096,
  },
  {
    id: 'u2net',
    name: 'U2-Net',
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
    name: 'Upscale Quality',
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
    name: 'YuNet',
    role: 'face_detect',
    providers: { darwin: { provider: 'cpu' } },
    // OpenCV Zoo face_detection_yunet, re-hosted by pollen-robotics at cae5105
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/yunet-cae5105.tar.zst',
    archiveBytes: 202_666,
    extractedBytes: 233_676,
    archiveSha256: '76aee5455627c810aa0584410dae9b32abe17a09158272fe8ac4d28cd92db358',
    license: 'MIT',
    minFreeMemoryMb: 512,
  },
]
