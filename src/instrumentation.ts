import '@/lib/zod-jitless'

/**
 * Boots the Node runtime through the server composition root.
 * The import sits inside the Node branch so the client and Edge builds drop it.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { bootServer } = await import('@/server/boot')

    await bootServer()
  }
}
