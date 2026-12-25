/** Resolves in a new task. Unlike a timer it isn't slowed in a background window. */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()

    port1.onmessage = () => {
      port1.close()
      resolve()
    }

    port2.postMessage(null)
  })
}

type ImageType = 'image/jpeg' | 'image/png'

/** Synchronous on purpose: `toBlob` waits for idle time and crawls in a background window. */
export function canvasImage(canvas: HTMLCanvasElement, type: ImageType): Blob {
  const url = canvas.toDataURL(type, 0.95)
  const bytes = atob(url.slice(url.indexOf(',') + 1))

  return new Blob(
    [
      Uint8Array.from(bytes, (char) => {
        return char.codePointAt(0) ?? 0
      }),
    ],
    { type },
  )
}

export function canvasJpeg(canvas: HTMLCanvasElement): Blob {
  return canvasImage(canvas, 'image/jpeg')
}
