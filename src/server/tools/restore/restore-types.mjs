// @ts-check

/**
 * @typedef {object} RestoreTunables
 * @property {number} modelSide
 * @property {number} denoiseSide
 * @property {number} denoiseOverlap
 * @property {number} faceDetectSide
 * @property {number} faceDetectMaxSide
 * @property {number} faceMin
 * @property {number} faceErode
 * @property {number} faceFeather
 * @property {number} colorThumb
 * @property {number} colorLevels
 */

/**
 * @typedef {object} RestoreModels
 * @property {string} [faceDetectorPath]
 * @property {string} [faceGeneratorPath]
 * @property {string} [denoiserPath]
 * @property {string} [colorizerPath]
 */

/**
 * @typedef {object} RestoreImageJob
 * @property {number} id
 * @property {'faces'|'denoise'|'colorize'} kind
 * @property {string} sourcePath
 * @property {RestoreModels} models
 * @property {RestoreTunables} tunables
 * @property {number} maxImagePixels
 * @property {boolean} hasAlpha
 * @property {number} [idleMs]
 */

/**
 * @typedef {object} InferReply
 * @property {{ width: number, height: number, data: ArrayBuffer, epUsed?: string }} result
 */

export {}
