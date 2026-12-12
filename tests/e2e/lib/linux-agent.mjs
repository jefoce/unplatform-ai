const LINUX_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36'

/**
 * Forces the Linux platform branch even on a macOS checkout.
 * The screenshots still need Linux CI to show the real renderer.
 */
export async function withLinuxPlatform(context, run) {
  const { driver } = context
  const original = await driver.evaluate('navigator.userAgent')

  await driver.send('Emulation.setUserAgentOverride', {
    userAgent: LINUX_UA,
    platform: 'Linux',
    acceptLanguage: 'en-US,en',
  })

  try {
    await run()
  } finally {
    await driver.send('Emulation.setUserAgentOverride', { userAgent: original })
  }
}
