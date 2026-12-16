import path from 'node:path'

/**
 * Tar executable and compatibility flags for the host platform.
 * Windows always uses the System32 bsdtar so Git Bash GNU tar never treats a drive letter as a host.
 */
export function tarCommand(params = {}) {
  const { platform = process.platform, env = process.env } = params

  if (platform === 'win32') {
    const root = env.SystemRoot ?? env.windir ?? 'C:\\Windows'

    return { command: path.win32.join(root, 'System32', 'tar.exe'), flags: [] }
  }

  if (platform === 'linux') {
    return { command: 'tar', flags: ['--force-local'] }
  }

  return { command: 'tar', flags: [] }
}

/**
 * Command and argv for a tar call on the host platform.
 */
export function tarInvocation(params) {
  const { args, platform, env } = params
  const { command, flags } = tarCommand({ platform, env })

  return { command, args: [...flags, ...args] }
}
