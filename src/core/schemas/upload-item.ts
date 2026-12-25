import { z } from 'zod'

import { MEDIA_KINDS } from '../media/media-types'
import { SceneHashSchema, SceneRefSchema } from '../scene/scene-settings'
import { storedEnum } from './stored-enum'

/**
 * Media kind shared by uploads and record snapshots.
 */
export const MediaKindSchema = storedEnum(MEDIA_KINDS)

const UPLOAD_SOURCES = ['file', 'link'] as const

export const UploadSourceSchema = storedEnum(UPLOAD_SOURCES)

const LINK_MODES = ['symlink', 'hardlink', 'copy'] as const

const StoredLinkModeSchema = storedEnum(LINK_MODES)

export type LinkMode = (typeof LINK_MODES)[number]

const UploadRemoteSchema = z.object({
  key: z.string(),
  sha256: z.string(),
  serverSha256: z.string().nullable(),
  size: z.number(),
  mtimeMs: z.number(),
  uploadedAt: z.string(),
  lastUsedAt: z.string(),
})

/** One upload row stored in `uploads/<uuid>.json`. */
export const UploadItemSchema = z.object({
  id: z.string(),
  source: UploadSourceSchema,
  kind: MediaKindSchema,
  mime: z.string(),
  ext: z.string(),
  originalName: z.string(),
  target: z.string().optional(),
  linkMode: StoredLinkModeSchema.optional(),
  sourceRecordId: z.string().optional(),
  refVersionId: z.string().nullable().optional(),
  sourceOutputId: z.string().optional(),
  sizeBytes: z.number(),
  sha256: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  durationSec: z.number().optional(),
  createdAt: z.string(),
  missing: z.boolean().optional(),
  remote: UploadRemoteSchema.optional(),

  /** Set while a link moves to another file. Left behind, its file and `target` may differ. */
  isRelinking: z.boolean().optional(),

  /** The 3D settings this file was drawn with, known before a scene is saved. */
  sceneHash: SceneHashSchema.optional(),

  /** Set on files made in the 3D tab. */
  scene: SceneRefSchema.optional(),
})

export type UploadRemote = z.infer<typeof UploadRemoteSchema>

export type UploadItem = z.infer<typeof UploadItemSchema>
