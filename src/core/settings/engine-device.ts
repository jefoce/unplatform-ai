export const ENGINE_DEVICES = ['auto', 'cpu', 'coreml', 'dml', 'cuda'] as const

type EngineDevice = (typeof ENGINE_DEVICES)[number]

/**
 * Device choice for the built-in engines.
 * `deviceId` selects one GPU on a multi-device host.
 */
export interface EngineDeviceSetting {
  device: EngineDevice
  deviceId?: number
}
