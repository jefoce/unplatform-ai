import { canLeave, endSession } from './scene-session'

/** Asks about unsaved changes. True when the window may close. */
export async function leaveScene(): Promise<boolean> {
  if (!(await canLeave())) {
    return false
  }

  endSession()

  return true
}
