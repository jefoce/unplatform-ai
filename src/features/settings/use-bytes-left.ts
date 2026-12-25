'use client'

import { bytesLeftOf } from '@/core/mlx/bytes-left'
import { useMlxStatus } from '@/features/models/use-mlx-status'

type BytesLeft = (id: string, bytes: number) => number

/** What the download of a model or LoRA still has to fetch on this Mac. */
export function useBytesLeft(): BytesLeft {
  const { data } = useMlxStatus()

  return (id, bytes) => {
    return bytesLeftOf({ id, bytes }, data?.spareBytes ?? {})
  }
}
