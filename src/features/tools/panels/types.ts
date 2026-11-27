import type { HistoryItem } from '@/lib/feed/output-items'

export interface ToolPanelProps {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
  layout?: 'panel' | 'bar'
}
