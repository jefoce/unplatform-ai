import type { HistoryItem } from '@/lib/feed/history-item'

export type ToolPanelLayout = 'panel' | 'bar'

export interface ToolPanelProps {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
  layout?: ToolPanelLayout
}
