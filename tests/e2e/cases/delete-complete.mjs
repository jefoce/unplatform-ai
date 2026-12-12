import fs from 'node:fs/promises'
import path from 'node:path'

import { openApp } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

// A video reference must meet the preset 240 px minimum side.
const IMAGE = await fs.readFile(new URL('../../fixtures/matting/subject-320.png', import.meta.url))

/**
 * Uploads one fixture and returns its upload id, not just the file.
 */
async function uploadImage(server) {
  const form = new FormData()

  form.append('file', new Blob([IMAGE], { type: 'image/png' }), 'delete-complete.png')

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload failed: ${String(response.status)} ${await response.text()}`)
  }

  const [item] = await response.json()

  if (item?.id === undefined) {
    throw new Error('Upload returned no id')
  }

  return item.id
}

async function uploadDirNames(server) {
  return fs.readdir(path.join(server.storageRoot, 'uploads'))
}

async function recordFileExists(server, recordId) {
  return fs.stat(path.join(server.storageRoot, 'videos', `${recordId}.json`)).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

async function deleteCleansUploadCase(context) {
  const { server } = context

  await openApp(context)

  const uploadId = await uploadImage(server)
  const record = await seedVideo(server, `delete complete ${String(Date.now())}`, {
    references: [uploadId],
  })

  const beforeUploads = await uploadDirNames(server)

  if (!beforeUploads.some((name) => name.startsWith(uploadId))) {
    throw new Error(`The upload ${uploadId} is missing before the delete`)
  }

  const beforeRecord = await recordFileExists(server, record.id)

  await server.api(`/api/generations/${record.id}`, { method: 'DELETE' })

  const after = await uploadDirNames(server)
  const afterRecord = await recordFileExists(server, record.id)

  if (after.some((name) => name.startsWith(uploadId))) {
    throw new Error(`The upload ${uploadId} outlived its only record`)
  }

  if (afterRecord) {
    throw new Error(`The record file ${record.id}.json outlived the delete`)
  }

  const listed = await server.api(`/api/uploads?ids=${uploadId}`)

  if (listed.length !== 0) {
    throw new Error(`Upload index still lists ${uploadId}`)
  }

  console.log(
    `# delete record json ${String(beforeRecord)} to ${String(afterRecord)}, uploads ${String(beforeUploads.length)} to ${String(after.length)}, upload ${uploadId} gone`,
  )
}

export const widths = [1440]

export const globs = ['src/server/jobs/record-cascade.ts', 'src/server/services/upload-cleanup.ts']

export const deleteCompleteCases = [
  {
    name: 'delete/removes-unreferenced-upload',
    run: deleteCleansUploadCase,
    needsSeed: false,
  },
]
