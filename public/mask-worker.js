let canvas = null
let context = null
let width = 1
let height = 1
let displayMask = new Uint8Array(1)
let fullMask = null
let fullWidth = 1
let fullHeight = 1
let imageBitmap = null
let tint = [255, 255, 255, 140]

function coverage(params) {
  const { distance, radius, falloff } = params

  if (distance >= radius) {
    return 0
  }

  const solid = radius * (1 - falloff)

  if (distance <= solid) {
    return 1
  }

  return (radius - distance) / (radius - solid)
}

function paintDot(params) {
  const { x, y, radius, falloff, isErase } = params
  const minX = Math.max(0, Math.floor(x - radius))
  const maxX = Math.min(width - 1, Math.ceil(x + radius))
  const minY = Math.max(0, Math.floor(y - radius))
  const maxY = Math.min(height - 1, Math.ceil(y + radius))

  for (let py = minY; py <= maxY; py += 1) {
    for (let px = minX; px <= maxX; px += 1) {
      const distance = Math.hypot(px - x, py - y)
      const amount = coverage({ distance, radius, falloff })

      if (amount <= 0) {
        continue
      }

      const index = py * width + px
      const current = displayMask[index]

      if (isErase) {
        displayMask[index] = Math.round(current * (1 - amount))

        continue
      }

      displayMask[index] = Math.round(current + (255 - current) * amount)
    }
  }
}

function paintSegment(params) {
  const { from, to, radius, falloff, isErase } = params
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  const step = Math.max(0.5, radius * 0.25)
  const count = Math.max(1, Math.ceil(distance / step))

  for (let index = 0; index <= count; index += 1) {
    const ratio = index / count

    paintDot({
      x: from.x + dx * ratio,
      y: from.y + dy * ratio,
      radius,
      falloff,
      isErase,
    })
  }
}

function render() {
  if (context === null) {
    return
  }

  context.clearRect(0, 0, width, height)

  if (imageBitmap !== null) {
    context.drawImage(imageBitmap, 0, 0, width, height)
  }

  const frame = context.getImageData(0, 0, width, height)
  const data = frame.data
  const [red, green, blue, alpha] = tint

  for (let pixel = 0; pixel < displayMask.length; pixel += 1) {
    const value = displayMask[pixel]

    if (value >= 255) {
      continue
    }

    const index = pixel * 4
    const amount = ((255 - value) / 255) * (alpha / 255)

    data[index] = Math.round(data[index] + (red - data[index]) * amount)
    data[index + 1] = Math.round(data[index + 1] + (green - data[index + 1]) * amount)
    data[index + 2] = Math.round(data[index + 2] + (blue - data[index + 2]) * amount)
  }

  context.putImageData(frame, 0, 0)
}

function resizeMask() {
  const next = new Uint8Array(width * height)

  if (fullMask !== null) {
    for (let y = 0; y < height; y += 1) {
      const sourceY = Math.min(fullHeight - 1, Math.floor((y / height) * fullHeight))

      for (let x = 0; x < width; x += 1) {
        const sourceX = Math.min(fullWidth - 1, Math.floor((x / width) * fullWidth))

        next[y * width + x] = fullMask[sourceY * fullWidth + sourceX]
      }
    }
  } else {
    next.fill(255)
  }

  displayMask = next
}

self.onmessage = (event) => {
  const message = event.data

  if (message.type === 'init') {
    canvas = message.canvas
    context = canvas.getContext('2d', { willReadFrequently: true })
    width = message.width
    height = message.height
    fullWidth = message.fullWidth
    fullHeight = message.fullHeight
    tint = message.tint
    canvas.width = width
    canvas.height = height
    resizeMask()
    render()

    return
  }

  if (message.type === 'resize') {
    width = message.width
    height = message.height
    canvas.width = width
    canvas.height = height
    resizeMask()
    render()

    return
  }

  if (message.type === 'image') {
    imageBitmap = message.bitmap
    render()

    return
  }

  if (message.type === 'mask') {
    fullMask = message.mask
    fullWidth = message.width
    fullHeight = message.height
    resizeMask()
    render()

    return
  }

  if (message.type === 'paint') {
    paintSegment({
      from: message.from,
      to: message.to,
      radius: message.radius,
      falloff: message.falloff,
      isErase: message.isErase,
    })
    render()

    return
  }

  if (message.type === 'clear') {
    displayMask.fill(0)
    render()
  }
}
