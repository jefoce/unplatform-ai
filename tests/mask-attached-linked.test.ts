import { createHash } from 'node:crypto'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { editRecordDir } from '@/server/edits/edit-files'
import { saveFileUpload } from '@/server/repos/uploads'
import { attachedToOf } from '@/server/services/image-create'
import { createLinkUpload } from '@/server/services/uploads'

import { createThreeVersionStack } from './helpers/edit-version-fixtures'
import { imageRecord } from './helpers/image-record'
import { pngBytes } from './helpers/mask-attached'

describe('the attached mask record from a linked output', () => {
  it('derives the picked version when the upload has no ref', async () => {
    const root = process.env.STORAGE_ROOT ?? ''
    const { card, original } = await createThreeVersionStack(root)
    const prime = await pngBytes(1, 1)

    await saveFileUpload({
      bytes: prime,
      originalName: 'prime.png',
      sha256: createHash('sha256').update(prime).digest('hex'),
      width: 1,
      height: 1,
    })

    // A record output link can carry no refVersionId, so the version must be
    // resolved from the stack by its file. Without it the run becomes a card.
    const upload = await createLinkUpload({
      absPath: path.join(editRecordDir(card.recordId), path.basename(original.file)),
      sourceRecordId: card.recordId,
      refVersionId: null,
    })

    const attached = await attachedToOf({
      ...imageRecord().input,
      maskSourceRecordId: card.recordId,
      maskPrimaryImageId: upload.id,
      maskDoc: {
        schemaVersion: 2,
        primaryImageId: upload.id,
        primaryVersionId: null,
        areas: [],
      },
    })

    expect(attached).toEqual({ recordId: card.recordId, versionId: original.id })
  })
})
