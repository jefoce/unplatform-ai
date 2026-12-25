import 'server-only'

import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

import { acceptForKinds } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'

import type { SystemAdapter } from './types'

const run = promisify(execFile)
const DIALOG_TIMEOUT = 10 * 60_000

export const win32: SystemAdapter = {
  canChooseFiles: async () => {
    return true
  },

  async chooseFiles({ kinds, multiple: isMultiple, prompt }) {
    const patterns = extensions(kinds)
      .map((ext) => {
        return `*.${ext}`
      })
      .join(';')

    const script = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '$form = New-Object System.Windows.Forms.Form',
      '$form.TopMost = $true',
      '$form.ShowInTaskbar = $false',
      '$form.WindowState = [System.Windows.Forms.FormWindowState]::Minimized',
      '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
      `$dialog.Title = ${quote(prompt)}`,
      `$dialog.Filter = ${quote(`Media|${patterns}`)}`,
    ]

    if (isMultiple) {
      script.push('$dialog.Multiselect = $true')
    }

    script.push("if ($dialog.ShowDialog($form) -eq 'OK') { $dialog.FileNames }")
    const { stdout } = await dialog(script)

    return lines(stdout)
  },

  async chooseFolder({ prompt }) {
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '$form = New-Object System.Windows.Forms.Form',
      '$form.TopMost = $true',
      '$form.ShowInTaskbar = $false',
      '$form.WindowState = [System.Windows.Forms.FormWindowState]::Minimized',
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
      `$dialog.Description = ${quote(prompt)}`,
      "if ($dialog.ShowDialog() -eq 'OK') { $dialog.SelectedPath }",
    ]

    const { stdout } = await dialog(script)

    const picked = stdout.trim()

    if (picked === '') {
      return null
    }

    return picked
  },

  async chooseSavePath({ prompt, name }) {
    const ext = path.extname(name).slice(1)

    const script = [
      // A path may hold letters the console code page lacks.
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      'Add-Type -AssemblyName System.Windows.Forms',
      '$form = New-Object System.Windows.Forms.Form',
      '$form.TopMost = $true',
      '$form.ShowInTaskbar = $false',
      '$form.WindowState = [System.Windows.Forms.FormWindowState]::Minimized',
      '$dialog = New-Object System.Windows.Forms.SaveFileDialog',
      `$dialog.Title = ${quote(prompt)}`,
      `$dialog.FileName = ${quote(name)}`,
      `$dialog.DefaultExt = ${quote(ext)}`,
      `$dialog.Filter = ${quote(`${ext.toUpperCase()}|*.${ext}`)}`,
      "if ($dialog.ShowDialog($form) -eq 'OK') { $dialog.FileName }",
    ]

    const { stdout } = await dialog(script)
    const picked = stdout.trim()

    if (picked === '') {
      return null
    }

    return picked
  },

  async reveal(file) {
    // explorer exits non-zero even on success, so ignore the result.
    await run('explorer', [`/select,${file}`]).catch(() => {})
  },
}

function extensions(kinds: readonly MediaKind[]): string[] {
  return acceptForKinds(kinds)
    .split(',')
    .filter(Boolean)
    .map((ext) => {
      return ext.slice(1)
    })
}

function lines(stdout: string): string[] {
  return stdout
    .split(/\r?\n/)
    .map((line) => {
      return line.trim()
    })
    .filter(Boolean)
}

/**
 * Escapes a prompt or a file name for a PowerShell single-quoted string. PowerShell ends
 * such a string at a curly quote too.
 */
function quote(value: string): string {
  return `'${value.replaceAll(/['\u2018-\u201B]/g, '$&$&')}'`
}

async function dialog(script: string[]) {
  return run('powershell', ['-NoProfile', '-STA', '-Command', script.join('\n')], {
    timeout: DIALOG_TIMEOUT,
    killSignal: 'SIGKILL',
  })
}
