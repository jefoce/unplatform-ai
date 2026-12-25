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
  activeGenerations: 'unplatform-ai:active-generations',
  restoreKind: 'unplatform-ai:restore-kind',
  toolEngines: 'unplatform-ai:tool-engines',
  glassLevel: 'unplatform-ai:glass-level',
  editorPreview: 'unplatform-ai:editor-preview',
  sceneDraft: 'unplatform-ai:scene-draft',
  sceneLibrary: 'unplatform-ai:scene-library',
  sceneView: 'unplatform-ai:scene-view',
  sceneFloor: 'unplatform-ai:scene-floor',
  websiteIntroShown: 'unplatform-ai:website-intro',
} as const

/**
 * Keys written before the shared prefix.
 * They are read only to move the value once.
 */
export const LEGACY_STORAGE_KEYS = {
  restoreKind: 'tool.restore.kind',
  glassLevel: 'glass-level',
} as const

export const STORAGE_KEY_LIST = Object.values(STORAGE_KEYS)
