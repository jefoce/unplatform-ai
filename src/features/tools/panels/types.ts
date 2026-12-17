import type { HistoryItem } from '@/lib/feed/output-items'

export type ToolPanelLayout = 'panel' | 'bar'

export interface ToolPanelProps {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
  layout?: ToolPanelLayout
}
