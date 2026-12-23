import 'server-only'

import { spawn } from 'node:child_process'

/**
 * Keeps an idle Mac from falling asleep in the middle of a long run or download. The display may
 * still turn off, and closing the lid still works. Returns a function that ends it.
 */
export function stayAwake(): () => void {
  // -w ends it with the app, also after a crash.
  const child = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], {
    stdio: 'ignore',
  })

  // Without it the run just goes on as before.
  child.on('error', () => {})
  child.unref()

  return () => {
    child.kill()
  }
}
