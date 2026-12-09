import 'server-only'

/**
 * ONNX Runtime logs a telemetry warning on every new session.
 * Disable it in the child env so one bootstrap warning stays one per boot.
 */
export const ENGINE_TELEMETRY_ENV = { ORT_DISABLE_TELEMETRY: '1' } as const
