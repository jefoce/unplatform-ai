export function percent(value: number): string {
  return `${Math.round(value)}%`
}

export function gainPercent(value: number): string {
  return percent(value * 100)
}

export function signed(value: number): string {
  const rounded = Math.round(value)

  if (rounded > 0) {
    return `+${rounded}`
  }

  return String(rounded)
}

export function secondsText(value: number): string {
  return `${value.toFixed(1)} s`
}

export function speedText(value: number): string {
  return `${Number(value.toFixed(2))}x`
}

export function degrees(value: number): string {
  return `${Math.round(value)}°`
}
