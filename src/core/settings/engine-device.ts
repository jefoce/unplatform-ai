import { z } from 'zod'

const ENGINE_DEVICES = ['auto', 'cpu', 'coreml', 'dml', 'cuda'] as const

export const EngineDeviceSettingSchema = z.object({
  device: z.enum(ENGINE_DEVICES),
  deviceId: z.number().int().min(0).optional(),
})

/**
 * Device choice for the built-in engines.
 * `deviceId` selects one GPU on a multi-device host.
 */
export type EngineDeviceSetting = z.infer<typeof EngineDeviceSettingSchema>

export const DEFAULT_ENGINE_DEVICE: EngineDeviceSetting = { device: 'auto' }
