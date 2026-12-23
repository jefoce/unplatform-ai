export interface BlurPreviewState {
  image: string | null
  depth: string | null
  focusDepth: number | null
  isRunning: boolean
  error: string | null
  missingModelIds: string[]
}
