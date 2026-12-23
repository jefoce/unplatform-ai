import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

export function modelDownloadStub(): ToolModelDownload {
  return {
    isDialogOpen: false,
    isDownloading: false,
    models: [],
    check: () => {},
    openFor: () => {},
    close: () => {},
    confirm: () => {},
    cancel: () => {},
    retry: () => {},
  }
}
