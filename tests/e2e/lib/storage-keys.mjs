/**
 * Mirrors STORAGE_KEYS in src/lib/storage-keys.ts.
 * A unit test keeps them equal.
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
}

export const STORAGE_KEY_LIST = Object.values(STORAGE_KEYS)
