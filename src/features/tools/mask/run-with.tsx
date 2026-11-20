'use client'

import { Play } from 'lucide-react'

import { Button } from '@/ui/Button'
import { Input } from '@/ui/form/Input'
import { OptionPopover } from '@/ui/OptionPopover'

import { type RunWithState, toolRunId } from './use-run-with'

export function RunWith(props: RunWithState) {
  const options = props.models.map((model) => {
    return toolRunId(model)
  })

  const labels = props.models.reduce<Record<string, string>>((next, model) => {
    next[toolRunId(model)] = model.title

    return next
  }, {})

  let selectedId = ''

  if (props.selected) {
    selectedId = toolRunId(props.selected)
  }

  const handleModelChange = (id: string) => {
    props.onSelectModel(id)
  }

  const handlePromptChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    props.onPromptChange(event.target.value)
  }

  if (!props.isLoading && props.models.length === 0) {
    return (
      <p data-run-with-empty className="px-1 text-xs text-fg-3">
        No ComfyUI model accepts masks. Add UPAI Mask to a workflow.
      </p>
    )
  }

  return (
    <div data-run-with className="flex items-center gap-2 px-1">
      <OptionPopover
        label="Run with"
        options={options}
        labels={labels}
        value={selectedId}
        onValueChange={handleModelChange}
        disabled={props.models.length === 0}
      />
      <Input
        aria-label="Mask run prompt"
        placeholder="Prompt"
        value={props.prompt}
        onChange={handlePromptChange}
        className="h-8 flex-1"
      />
      <Button
        size="sm"
        variant="secondary"
        loading={props.isRunning}
        disabled={!props.canRun}
        onClick={props.onRun}
      >
        <Play size={14} aria-hidden />
        Run
      </Button>
    </div>
  )
}
