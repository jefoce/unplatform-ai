import type { BuiltinModel } from './model-schema'

/**
 * Built-in ONNX weights.
 * Revisions are pinned to the Hugging Face commit that holds the file.
 */
export const BUILTIN_MODELS = [
  {
    id: 'realesr-general-x4v3',
    toolRole: 'upscale',
    title: 'Real-ESRGAN x4 (general)',
    revision: 'c6a971706797c7502945a2b4c4274fce4900d4ab',
    license: {
      id: 'BSD-3-Clause',
      // The ONNX repo declares bsd-3-clause in its card. Upstream xinntao/Real-ESRGAN is BSD-3-Clause.
      url: 'https://github.com/xinntao/Real-ESRGAN/blob/master/LICENSE',
    },
    minFreeMemoryMb: 2048, // Peak RSS 1966 MB measured on CPU.
    files: [
      {
        path: 'realesr-general-x4v3.onnx',
        // Verified 2026-11-19 against the file on disk and the HF API.
        url: 'https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/c6a971706797c7502945a2b4c4274fce4900d4ab/realesr-general-x4v3.onnx',
        sha256: '1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112',
        bytes: 4_866_417,
      },
    ],
  },
  {
    id: 'rmbg-1.4',
    toolRole: 'remove_background',
    title: 'RMBG-1.4',
    revision: 'da1d078376e6691105a5530a374a010627fc60b5',
    license: {
      id: 'bria-rmbg-1.4',
      // The model card declares license other, license_name bria-rmbg-1.4 and this link.
      url: 'https://bria.ai/bria-huggingface-model-license-agreement/',
    },
    minFreeMemoryMb: 1536, // Peak RSS 943 MB measured on CPU plus headroom.
    files: [
      {
        path: 'onnx/model.onnx',
        // Verified 2026-11-19 against the file on disk and the HF API.
        url: 'https://huggingface.co/briaai/RMBG-1.4/resolve/da1d078376e6691105a5530a374a010627fc60b5/onnx/model.onnx',
        sha256: '8cafcf770b06757c4eaced21b1a88e57fd2b66de01b8045f35f01535ba742e0f',
        bytes: 176_153_355,
      },
    ],
  },
  {
    id: 'sam2.1-hiera-tiny',
    toolRole: 'segment',
    title: 'SAM 2.1 Hiera tiny',
    revision: '814a066640debee5a91e70aa401fb8e17e030503',
    license: {
      id: 'Apache-2.0',
      // The ONNX repo declares no license. Upstream facebook/sam2.1-hiera-tiny is Apache-2.0.
      url: 'https://github.com/facebookresearch/sam2/blob/main/LICENSE',
    },
    minFreeMemoryMb: 2560, // Encoder peak RSS 2300 MB measured on CPU.
    files: [
      {
        path: 'onnx/vision_encoder.onnx',
        // Verified 2026-11-19 against the file on disk and the HF API.
        url: 'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/vision_encoder.onnx',
        sha256: '4f30aacd3aaefbca81a0b7fe4c1fc96345570ea0a6f80ced599493d1b3be2e8c',
        bytes: 354_238,
      },
      {
        path: 'onnx/vision_encoder.onnx_data',
        // Verified 2026-11-19 against the file on disk and the HF API.
        url: 'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/vision_encoder.onnx_data',
        sha256: 'e83df9866a5afe68ea7f0f721f18f65137fc3acbf0da1c74e946d363e09c69cc',
        bytes: 134_084_864,
      },
      {
        path: 'onnx/prompt_encoder_mask_decoder.onnx',
        // Verified 2026-11-19 against the file on disk and the HF API.
        url: 'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/prompt_encoder_mask_decoder.onnx',
        sha256: '874414704c5d686db7d206a35f6e15d26563d50c8c4468fccc6739bd7e491dcf',
        bytes: 213_114,
      },
      {
        path: 'onnx/prompt_encoder_mask_decoder.onnx_data',
        // Verified 2026-11-19 against the file on disk and the HF API.
        url: 'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/prompt_encoder_mask_decoder.onnx_data',
        sha256: 'e9874d900dd4134ed60eab1e97910327c2419e0b2954485d8fd6e7f1a1470f47',
        bytes: 20_958_208,
      },
    ],
  },
] satisfies readonly BuiltinModel[]
