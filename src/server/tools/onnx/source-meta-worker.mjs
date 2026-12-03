// @ts-check
import sharp from 'sharp'

process.on('message', (message) => {
  const request = /** @type {{ id?: number, sourcePath?: string, maxImagePixels?: number }} */ (
    message
  )
  const sourcePath = String(request.sourcePath ?? '')
  const maxImagePixels = Number(request.maxImagePixels ?? 0)

  sharp(sourcePath, maxImagePixels > 0 ? { limitInputPixels: maxImagePixels } : {})
    .metadata()
    .then((metadata) => {
      process.send?.({
        id: request.id,
        type: 'source-meta',
        width: metadata.width ?? 0,
        height: metadata.height ?? 0,
        hasAlpha: metadata.hasAlpha ?? false,
      })
    })
    .catch((error) => {
      process.send?.({ id: request.id, type: 'error', message: String(error) })
    })
    .finally(() => {
      process.exit(0)
    })
})

process.send?.({ type: 'ready' })
