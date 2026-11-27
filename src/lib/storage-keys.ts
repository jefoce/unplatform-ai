/**
 * localStorage keys shared by the app.
 */
export const STORAGE_KEYS = {
  historyView: 'unplatform-ai:view',
  imageView: 'unplatform-ai:image-view',
  videoDraft: 'unplatform-ai:draft',
  imageDraft: 'unplatform-ai:image-draft',
  workspaceTab: 'unplatform-ai:workspace-tab',
  settingsPrompted: 'unplatform-ai:settings-prompted',
  lastSeenAt: 'unplatform-ai:lastSeenAt',
  restoreKind: 'tool.restore.kind',
  glassLevel: 'glass-level',
} as const

export const STORAGE_KEY_LIST = Object.values(STORAGE_KEYS)
