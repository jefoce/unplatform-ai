import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { type SceneMode, type SceneOutput, START_FORMAT } from '@/core/scene/clip'
import type { SceneDocument } from '@/core/scene/scene-document'
import {
  canonicalText,
  SCENE_LOOK_VERSION,
  type SceneSettings,
  type SceneShot,
  shotMoment,
} from '@/core/scene/scene-settings'
import { SCENE_TEMPLATES } from '@/core/scene/scene-templates'
import { toStill } from '@/core/scene/still-shot'
import type { SceneRecord } from '@/core/schemas/scene-record'
import type { NewSceneSetup, SceneRequest } from '@/features/shared/scene-builder-store'
import { confirmAction } from '@/ui/confirm'

import {
  claimLeftDraft,
  claimNewDraft,
  clearDraft,
  dropClaim,
  holdDraft,
  type OpenDraft,
  releaseDraft,
} from './scene-drafts'
import { resetSteps, useSceneStore } from './scene-store'
import { resetVoiceWork } from './voice-work'

interface Session {
  sceneId: string | null
  title: string | null
  document: SceneDocument
  output: SceneOutput
}

/** A starter scene, as a clip or as one shot. */
function newDocument(mode: SceneMode, setup?: NewSceneSetup): SceneDocument {
  const [first] = SCENE_TEMPLATES

  const template =
    SCENE_TEMPLATES.find((candidate) => {
      return candidate.id === setup?.templateId
    }) ?? first

  if (!template) {
    throw new Error('Scene templates are empty')
  }

  const scene: SceneDocument = {
    look: 'clay',
    light: 'day',
    format: { ...START_FORMAT, ...setup?.format, mode },
    framing: template.framing,
    objects: template.objects,
    move: { kind: 'dolly', amount: 0.6, ease: 'in-out', shake: 0 },
  }

  // One shot has no time, so nobody is caught mid-step.
  if (mode === 'still') {
    return toStill(scene, 0)
  }

  return scene
}

function sessionOf(request: SceneRequest): Session {
  const { source } = request

  if (source.kind === 'record') {
    const { id, title, document, output } = source.scene

    return { sceneId: id, title, document, output }
  }

  if (source.kind === 'settings') {
    const { document, output } = source.settings

    return { sceneId: null, title: null, document, output }
  }

  const { mode, setup } = source

  return { sceneId: null, title: null, document: newDocument(mode, setup), output: 'grey' }
}

/** The moment a run used, when the request is about a run. */
function playheadOf(request: SceneRequest): number | undefined {
  const { source } = request

  if (source.kind === 'record') {
    return source.at
  }

  if (source.kind === 'settings') {
    return shotMoment(source.settings.shot)
  }

  return undefined
}

function savedText(document: SceneDocument, output: SceneOutput): string {
  return canonicalText({ document, output })
}

function begin(session: Session): void {
  const { sceneId, title, document, output } = session

  resetSteps()
  resetVoiceWork()

  useSceneStore.setState({
    ...{ sceneId, title, document, output },
    savedText: savedText(document, output),
    past: [],
    future: [],
    selectedId: null,
    alsoIds: [],
    joint: null,
    tab: 'add',
    track: 'move',
    tool: 'translate',
    view: 'shot',
    isPlaying: false,
    at: 0,
  })
}

/** Counts the scenes that were asked for, so a late one never replaces a newer one. */
let latest = 0
let loading = Promise.resolve()

/** The backup to go on with. A scene of an old run opens exactly as it was, without one. */
async function openDraft(request: SceneRequest, session: Session): Promise<OpenDraft> {
  if (!isNil(playheadOf(request))) {
    return claimNewDraft()
  }

  try {
    const left = await claimLeftDraft(session.sceneId, session.document.format.mode)

    return left ?? (await claimNewDraft())
  } catch {
    return claimNewDraft(true)
  }
}

async function show(request: SceneRequest, turn: number): Promise<void> {
  if (turn !== latest) {
    return
  }

  const session = sessionOf(request)
  const { claim, draft, isBlocked } = await openDraft(request, session)

  if (turn !== latest) {
    dropClaim(claim)

    return
  }

  begin(session)
  holdDraft(claim)
  useSceneStore.setState({ at: playheadOf(request) ?? 0 })

  if (draft) {
    useSceneStore.setState({ document: draft.document, output: draft.output })
    toast.info('Your unsaved 3D scene is back', { id: 'scene-draft' })
  }

  if (isBlocked) {
    toast.warning(
      'Unsaved work of this scene could not be brought back. It is still stored. Restart the app and open the scene again',
      { id: 'scene-draft' },
    )
  }
}

/**
 * Shows what the request asks for. Work from a closed or crashed window comes back,
 * but not work that another window still has open. One at a time, so two quick calls
 * never compete for the same backup.
 */
async function load(request: SceneRequest): Promise<boolean> {
  latest += 1

  const turn = latest

  const run = () => {
    return show(request, turn)
  }

  loading = loading.then(run, run)
  await loading

  return turn === latest
}

/** Loads what the window was opened for. */
export async function startSession(request: SceneRequest): Promise<void> {
  if (await load(request)) {
    useSceneStore.setState({ request })
  }
}

/** The window closed, maybe before its scene was there. */
export function cancelStart(): void {
  latest += 1
  resetVoiceWork()
}

/** Switches to another card without closing the window. */
export async function switchSession(request: SceneRequest): Promise<void> {
  if (await canLeave()) {
    clearDraft()
    await load(request)
  }
}

/** After a save the window goes on with the saved card, in case the next step fails. */
export function markSaved(scene: SceneRecord): void {
  const { id, title, document, output } = scene

  clearDraft()
  useSceneStore.setState({ sceneId: id, title, savedText: savedText(document, output) })
}

/**
 * Forgets the backup of this session: its own changes, or one it brought back.
 * A backup it never showed, also one of the same card, stays.
 */
export function endSession(): void {
  clearDraft()
  releaseDraft()
}

function isChanged(): boolean {
  const { document, output, savedText: saved } = useSceneStore.getState()

  return savedText(document, output) !== saved
}

/** Asks before unsaved work is lost. */
export async function canLeave(): Promise<boolean> {
  if (!isChanged()) {
    return true
  }

  return confirmAction({
    title: 'Discard your changes?',
    message: 'This 3D scene was changed but not saved.',
    confirmLabel: 'Discard',
    cancelLabel: 'Keep editing',
    tone: 'danger',
  })
}

/** The open scene as settings for one render. */
export function currentSettings(shot: SceneShot): SceneSettings {
  const { document, output } = useSceneStore.getState()

  return { look: SCENE_LOOK_VERSION, document, output, shot }
}
