import { z } from 'zod'

/** The published pack version this app installs. Manager installs an exact version without its catalog. */
export const PACK_VERSION = '0.2.0'

export const PACK_ID = 'unplatform-ai-provider-node'

/** Runs on the computer that has ComfyUI. */
export const PACK_COMMAND = `comfy node install ${PACK_ID}`

const PACK_INSTALL_STATUSES = [
  'ready',
  'lan-off',
  'token',
  'outdated',
  'incompatible',
  'restart',
  'working',
  'refused',
  'no-manager',
  'offline',
  'unknown',
  'failed',
] as const

export type PackInstallStatus = (typeof PACK_INSTALL_STATUSES)[number]

/** The browser checks the answer too, because the call can outlive a page update. */
export const PackInstallResultSchema = z.object({
  status: z.enum(PACK_INSTALL_STATUSES),
  message: z.string(),

  /** Set when the user has to run something on the ComfyUI computer. */
  command: z.string().nullable(),
})

export type PackInstallResult = z.infer<typeof PackInstallResultSchema>

export const PackInstallBodySchema = z.object({ baseUrl: z.string() })

export type PackInstallBody = z.infer<typeof PackInstallBodySchema>

const RUN_COMMAND = 'Run this command on the computer with ComfyUI, then restart ComfyUI.'

const MESSAGES: Record<PackInstallStatus, string> = {
  ready: 'The pack is installed and running.',
  'lan-off':
    'The pack is installed. Open ComfyUI Settings > Unplatform AI, turn on LAN access and set a token.',
  token: 'The pack is installed and asks for its token. Enter it above, then press Test.',
  outdated: `An older pack is installed. Update it to ${PACK_VERSION} or newer in ComfyUI Manager, then restart ComfyUI.`,
  incompatible: 'Something else answers at this address. Check the URL.',
  restart: 'The pack is installed. Restart ComfyUI to finish.',
  working: 'ComfyUI Manager is still installing. Press Install pack again in a minute to check.',
  refused: `ComfyUI Manager does not allow this install over the network. ${RUN_COMMAND}`,
  'no-manager': `ComfyUI Manager is not running there. ${RUN_COMMAND}`,
  offline: 'Start ComfyUI, then try again.',
  unknown: 'ComfyUI did not answer clearly, so nothing was installed. Try again.',
  failed: `The install did not finish. ${RUN_COMMAND}`,
}

const NEEDS_COMMAND: ReadonlySet<PackInstallStatus> = new Set(['refused', 'no-manager', 'failed'])

export function packInstallResult(status: PackInstallStatus): PackInstallResult {
  let command: string | null = null

  if (NEEDS_COMMAND.has(status)) {
    command = PACK_COMMAND
  }

  return { status, message: MESSAGES[status], command }
}

/** True when `version` is `wanted` or newer. An unreadable version counts as older. */
export function isVersionAtLeast(version: string, wanted: string): boolean {
  const parts = version.split('.').map(Number)
  const goal = wanted.split('.').map(Number)

  if (parts.some(Number.isNaN)) {
    return false
  }

  for (const [index, want] of goal.entries()) {
    const have = parts[index] ?? 0

    if (have !== want) {
      return have > want
    }
  }

  return true
}
