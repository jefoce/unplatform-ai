import { uniq } from 'lodash-es'

import { withTimelineNote } from '@/lib/timeline-note'

/** Question before History items are deleted, with the timeline projects that use them. */
export function withRecordNote(message: string, recordIds: string[]): Promise<string> {
  return withTimelineNote(message, { recordIds: uniq(recordIds), uploadIds: [] })
}
