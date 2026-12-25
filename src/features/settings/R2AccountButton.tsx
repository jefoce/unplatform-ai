'use client'

import type { CloudflareAccount } from '@/core/api/connections'
import { Button } from '@/ui/Button'

interface R2AccountButtonProps {
  account: CloudflareAccount
  isDisabled: boolean
  onSelect: (accountId: string) => Promise<void>
}

export function R2AccountButton(props: R2AccountButtonProps) {
  const { account, isDisabled } = props

  const handleSelect = () => {
    void props.onSelect(account.id)
  }

  return (
    <Button size="sm" variant="outline" disabled={isDisabled} onClick={handleSelect}>
      {account.name}
    </Button>
  )
}
