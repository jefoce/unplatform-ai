import './globals.css'

import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { headers } from 'next/headers'
import { Toaster } from 'sonner'

import { IMAGE_ISLAND_HEIGHT_PX, IMAGE_ISLAND_TOP_PX } from '@/core/constants'
import { WARNING_SURFACE_CLASSES } from '@/ui/warning-surface'

const TOAST_GAP_PX = 8
const TOAST_RIGHT = 'var(--toast-right, 16px)'

/**
 * Clear the top bar: its offset and height, plus a small gap.
 */
const TOAST_TOP_PX = IMAGE_ISLAND_TOP_PX + IMAGE_ISLAND_HEIGHT_PX + TOAST_GAP_PX

const TOAST_ACTION_CLASSES =
  'shrink-0 whitespace-nowrap rounded-control px-2 py-1 focus-visible:bg-hover-strong'

const OS_SCRIPT = `const ua = navigator.userAgent
if (/Windows/.test(ua)) {
  document.documentElement.dataset.os = 'windows'
} else if (/Linux/.test(ua) && !/Android/.test(ua)) {
  document.documentElement.dataset.os = 'linux'
} else {
  document.documentElement.dataset.os = 'other'
}
addEventListener('securitypolicyviolation', (event) => {
  console.error('[unplatform-ai] CSP violation', event.violatedDirective, event.blockedURI)
})`

const inter = localFont({
  src: './fonts/inter-latin-100-900.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
})

const TOAST_CLASSES =
  'flex w-full items-center gap-2.5 rounded-control glass [--glass-tint:var(--color-toast)] px-4 py-3 text-sm text-fg shadow-float'

const grotesk = localFont({
  src: './fonts/space-grotesk-latin-300-700.woff2',
  variable: '--font-space-grotesk',
  weight: '300 700',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
})

export const metadata: Metadata = {
  title: 'Unplatform AI',
}

interface RootLayoutProps {
  children: React.ReactNode
}

export default async function RootLayout(props: RootLayoutProps) {
  const { children } = props
  const nonce = (await headers()).get('x-nonce') ?? undefined

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${grotesk.variable} font-sans antialiased`}
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: OS_SCRIPT }} />
      </head>
      <body className="select-none">
        <svg
          aria-hidden="true"
          focusable="false"
          className="pointer-events-none fixed size-0 overflow-hidden"
        >
          <filter id="glass-refraction" x="0" y="0" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.008 0.012"
              numOctaves="2"
              seed="7"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="10"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
        {children}
        <div data-keep-panels>
          <Toaster
            theme="dark"
            position="top-right"
            offset={{ top: TOAST_TOP_PX, right: TOAST_RIGHT }}
            toastOptions={{
              unstyled: true,
              classNames: {
                toast: TOAST_CLASSES,
                warning: WARNING_SURFACE_CLASSES,
                actionButton: TOAST_ACTION_CLASSES,
                cancelButton: TOAST_ACTION_CLASSES,
              },
            }}
          />
        </div>
      </body>
    </html>
  )
}
