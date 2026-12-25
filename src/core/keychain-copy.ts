export const KEYCHAIN_SERVICE = 'unplatform-ai'

export const KEYCHAIN_SINGLE_ACCOUNT = 'secrets'

export const KEYCHAIN_README_URL =
  'https://github.com/jefoce/unplatform-ai/blob/HEAD/README.md#where-your-keys-are-stored'

export const FILE_STORAGE_PATH = '~/.unplatform-ai/secrets.json'

export const FILE_STORAGE_WARNING =
  "Keys in a file aren't encrypted. Any app or script running under your user account can read them. Use this only if you don't want to give Unplatform AI keychain access."

export const KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE = 'System keychain'

export const KEYCHAIN_FILE_COMPARE_SYSTEM_BODY = "Encrypted by your OS. Other apps can't read it."

export const KEYCHAIN_FILE_COMPARE_FILE_TITLE = 'File'

export const KEYCHAIN_FILE_COMPARE_FILE_BODY = 'Not encrypted. Any app running as you can read it.'

export const KEYCHAIN_FILE_CONFIRM_LINE =
  "Choose this only if you don't want to allow keychain access."

export const KEYCHAIN_KEEP_KEYCHAIN_LABEL = 'Keep keychain'

export const KEYCHAIN_FILE_PATH_COPY_LABEL = 'Copy file path'

export const KEYCHAIN_FILE_PATH_COPIED = 'Path copied'

export const KEYCHAIN_WHY =
  'Your system keychain is the most secure place for API keys. On macOS and Windows they never touch a plain file.'

export const KEYCHAIN_WHERE_LABEL = 'Where:'

export const KEYCHAIN_OS_DIALOG_LABEL = 'What the OS dialog will look like:'

export const KEYCHAIN_MAC_ALLOW = 'Always Allow'

export const KEYCHAIN_MAC_TAIL =
  ". macOS asks again after an app update, because the app isn't notarized."

const KEYCHAIN_MAC_HINT = `Choose ${KEYCHAIN_MAC_ALLOW}${KEYCHAIN_MAC_TAIL}`

const KEYCHAIN_LINUX_HINT = 'Your keyring may ask to unlock.'

const KEYCHAIN_WINDOWS_HINT = 'Credential Manager never prompts.'

const KEYCHAIN_OTHER_HINT = 'Your system may ask for access.'

export const KEYCHAIN_NOT_NOW_WARNING =
  "Without keys, Generate and model tests won't work. Add keys in Settings > Keys when you're ready."

export const KEYCHAIN_CONTINUE_LABEL = 'Continue'

export const KEYCHAIN_WAITING_MESSAGE = 'Waiting for macOS. Answer the system dialog.'

export const KEYCHAIN_ALLOW_ACCESS_LABEL = 'Allow keychain access'

export const KEYCHAIN_FILE_MOVE_WARNING =
  'macOS will still ask because moving keys reads the keychain.'

export const KEYCHAIN_EMPTY_FILE_TITLE = 'Start with an empty file?'

export const KEYCHAIN_EMPTY_FILE_BODY =
  'Keychain access was denied. The keychain item will be left untouched, and you can add keys later and save them to the file.'

export const KEYCHAIN_EMPTY_FILE_CONFIRM_LABEL = 'Start with an empty file'

export const KEYCHAIN_EMPTY_FILE_TOAST = 'Started with an empty file'

export const KEYCHAIN_EMPTY_FILE_ERROR = 'Could not start with an empty file'

export const KEYCHAIN_NOT_NOW_LABEL = 'Not now'

export const KEYCHAIN_USE_FILE_LABEL = 'Use a file instead'

export const KEYCHAIN_USE_FILE_CONFIRM_LABEL = 'Use a file'

export const KEYCHAIN_USE_SYSTEM_CONFIRM_LABEL = 'Use the system keychain'

export const KEYCHAIN_SAVE_TO_FILE_LABEL = 'Save to file'

export const KEYCHAIN_CANCEL_LABEL = 'Cancel'

export const KEYCHAIN_RESTORE_BUTTON_LABEL = 'Restore keys'

export const KEYCHAIN_RESTORE_LABEL = 'Restore'

export const KEYCHAIN_RESTORE_BODY =
  'Unplatform AI found keys saved earlier in your Keychain (or Credential Manager or keyring):'

export const KEYCHAIN_KEYS_HEADING = 'Keys'

export const KEYCHAIN_STORAGE_HEADING = 'Where your keys are stored'

export const KEYCHAIN_SYSTEM_STORAGE_LABEL = 'System keychain (recommended)'

export const KEYCHAIN_FILE_STORAGE_LABEL = 'Local file (less secure)'

export const KEYCHAIN_DENIED_TITLE = 'Keychain access was denied'

export const KEYCHAIN_DENIED_BODY = 'Try again, or store keys in a local file instead.'

export const KEYCHAIN_TRY_AGAIN_LABEL = 'Try again'

export const KEYCHAIN_FILE_CONFIRM_TITLE = 'Store keys in a file?'

export const KEYCHAIN_SAVE_FILE_CONFIRM_TITLE = 'Save keys to a file?'

export const KEYCHAIN_SYSTEM_CONFIRM_TITLE = 'Store keys in the system keychain?'

export const KEYCHAIN_SYSTEM_CONFIRM_MESSAGE =
  'Keys will be moved from the local file to the system keychain.'

const KEYCHAIN_FILE_SAVE_NOTE = `No system keyring was found on this system. Keys will be saved to ${FILE_STORAGE_PATH} with owner-only permissions (0600, or a Windows ACL).`

export const KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE = `${KEYCHAIN_FILE_SAVE_NOTE}\n\n${FILE_STORAGE_WARNING}`

export const KEYCHAIN_MOVED_TOAST = 'Keys moved'

export const KEYCHAIN_LEFTOVER_FILE_NOTE =
  'Old key copies may still be in the local file. Your keys work from the system keychain.'

export const KEYCHAIN_LEFTOVER_SYSTEM_NOTE =
  'Old key copies may still be in the system keychain. Your keys work from the local file.'

export const KEYCHAIN_LEFTOVER_BUTTON_LABEL = 'Remove old copies'

export const KEYCHAIN_LEFTOVER_TOAST = 'Old key copies removed'

export const KEYCHAIN_LEFTOVER_ERROR = 'Could not remove the old key copies'

export const KEYCHAIN_RESTORED_TOAST = 'Keys restored'

export const KEYCHAIN_READ_ERROR = 'Could not read keys'

export const KEYCHAIN_PROMPT_ERROR = 'Could not close the keychain prompt'

export const KEYCHAIN_SWITCH_ERROR = 'Could not move keys'

export const KEYCHAIN_RESTORE_ERROR = 'Could not restore keys'

export const KEYCHAIN_REMOVE_BODY = 'The saved key will be removed when you save.'

export const KEYCHAIN_REMOVE_CONFIRM_LABEL = 'Remove'

export const KEYCHAIN_README_LINK_LABEL = 'How keys are stored'

const KEYCHAIN_OS_LABELS = {
  macos: 'Keychain',
  windows: 'Credential Manager',
  linux: 'keyring',
  other: 'system keychain',
} as const

const KEYCHAIN_STORAGE_DETAILS = {
  macos: 'macOS Keychain',
  windows: 'Windows Credential Manager',
  linux: 'Linux Secret Service',
  other: 'System keychain',
} as const

const KEYCHAIN_OS_HINTS = {
  macos: KEYCHAIN_MAC_HINT,
  windows: KEYCHAIN_WINDOWS_HINT,
  linux: KEYCHAIN_LINUX_HINT,
  other: KEYCHAIN_OTHER_HINT,
} as const

export type KeychainOsKind = keyof typeof KEYCHAIN_OS_LABELS

export function keychainOsKind(os: string): KeychainOsKind {
  if (os === 'darwin' || os === 'macos') {
    return 'macos'
  }

  if (os === 'win32' || os === 'windows') {
    return 'windows'
  }

  if (os === 'linux') {
    return 'linux'
  }

  return 'other'
}

function keychainOsLabel(os: string): string {
  return KEYCHAIN_OS_LABELS[keychainOsKind(os)]
}

export function keychainStorageDetail(os: string): string {
  return KEYCHAIN_STORAGE_DETAILS[keychainOsKind(os)]
}

export function keychainOsHint(os: string): string {
  return KEYCHAIN_OS_HINTS[keychainOsKind(os)]
}

export function keychainRestoreTitle(os: string): string {
  return `Restore keys from your ${keychainOsLabel(os)}?`
}

export function keychainRemoveTitle(label: string): string {
  return `Remove ${label}?`
}
