import sharp from 'sharp'

/**
 * One square RGBA PNG of a single color.
 */
export async function solidPng(size: number): Promise<Buffer> {
  return sharp({ create: { width: size, height: size, channels: 4, background: '#4488cc' } })
    .png()
    .toBuffer()
}
