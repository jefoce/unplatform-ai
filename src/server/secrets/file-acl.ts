import 'server-only'

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { isEmpty, isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'

const execFileAsync = promisify(execFile)

const SYSTEM_PRINCIPALS = new Set([
  'nt authority\\system',
  'builtin\\administrators',
  'creator owner',
  'owner rights',
])

/**
 * Arguments for the current-user-only grant command.
 */
export function buildIcaclsGrantArgs(user: string, file: string): string[] {
  return [file, '/inheritance:r', '/grant:r', `${user}:F`]
}

/**
 * Arguments for reading the file ACL.
 */
export function buildIcaclsReadArgs(file: string): string[] {
  return [file]
}

/**
 * Principal names in icacls output.
 * Handles two-word system groups and domain-qualified users.
 */
export function parseIcaclsPrincipals(output: string): string[] {
  const pattern =
    /(?:^|\s)((?:(?:NT AUTHORITY|APPLICATION PACKAGE AUTHORITY|NT SERVICE|BUILTIN)\\[^\s:]+)|(?:CREATOR OWNER|OWNER RIGHTS)|(?:[^\s:]+\\[^\s:]+)|(?:[^\s:]+)):((?:\([^)]*\))+)/g

  const principals: string[] = []
  let match = pattern.exec(output)

  while (!isNil(match)) {
    const principal = match[1]?.trim()

    if (isNonEmptyString(principal) && !principals.includes(principal)) {
      principals.push(principal)
    }

    match = pattern.exec(output)
  }

  return principals
}

function principalMatchesUser(principal: string, user: string): boolean {
  if (principal === user) {
    return true
  }

  if (user.includes('\\')) {
    return false
  }

  const last = principal.split('\\').at(-1) ?? ''

  return last === user
}

/**
 * True only when every listed principal is the current user or a system principal.
 * Broad groups like Everyone and BUILTIN\\Users are rejected.
 */
export function isCurrentUserOnlyAcl(output: string, user: string): boolean {
  const normalizedUser = user.trim().toLowerCase()
  const principals = parseIcaclsPrincipals(output)

  if (!isNonEmptyString(normalizedUser) || isEmpty(principals)) {
    return false
  }

  let hasCurrentUser = false

  for (const principal of principals) {
    const normalized = principal.trim().toLowerCase()

    if (principalMatchesUser(normalized, normalizedUser)) {
      hasCurrentUser = true
      continue
    }

    if (!SYSTEM_PRINCIPALS.has(normalized)) {
      return false
    }
  }

  return hasCurrentUser
}

/**
 * Locks a newly written secrets file to the current Windows user.
 */
export async function grantWindowsFileAcl(file: string): Promise<void> {
  const user = process.env.USERNAME?.trim()

  if (!isNonEmptyString(user)) {
    throw new Error('USERNAME is missing, cannot lock the secrets file')
  }

  await execFileAsync('icacls', buildIcaclsGrantArgs(user, file), {
    encoding: 'utf8',
    windowsHide: true,
  })
}

/**
 * Throws when a Windows secrets file allows another user.
 */
export async function assertWindowsFileAcl(file: string): Promise<void> {
  const user = process.env.USERNAME?.trim()

  if (!isNonEmptyString(user)) {
    throw new Error('USERNAME is missing, cannot verify the secrets file')
  }

  const { stdout } = await execFileAsync('icacls', buildIcaclsReadArgs(file), {
    encoding: 'utf8',
    windowsHide: true,
  })

  if (!isCurrentUserOnlyAcl(stdout, user)) {
    throw new Error('Secrets file permissions allow another user')
  }
}
