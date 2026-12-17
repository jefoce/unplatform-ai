/**
 * JS expression that paints an element's background layers down to its first
 * opaque ancestor and returns the average painted channel.
 */
export function paintedLuminanceExpression(selector) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (el === null) return null
    const parse = (value) => {
      const match = value.match(/rgba?\\(([^)]+)\\)/)
      if (match === null) return null
      const parts = match[1].split(',').map(Number)
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1]
    }
    const layers = []
    let node = el
    while (node !== null) {
      const layer = parse(getComputedStyle(node).backgroundColor)
      if (layer !== null && layer[3] > 0) layers.push(layer)
      if (layer !== null && layer[3] >= 1) break
      node = node.parentElement
    }
    let painted = [20, 20, 20]
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const [red, green, blue, alpha] = layers[index]
      painted = [
        red * alpha + painted[0] * (1 - alpha),
        green * alpha + painted[1] * (1 - alpha),
        blue * alpha + painted[2] * (1 - alpha),
      ]
    }
    return (painted[0] + painted[1] + painted[2]) / 3
  })()`
}
