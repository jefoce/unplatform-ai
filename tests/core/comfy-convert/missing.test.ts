import { describe, expect, it } from 'vitest'

import { findMissing } from '@/core/comfy-convert/missing'
import type { Workflow } from '@/core/comfy-convert/workflow'

import { convert, textToImage, workflow } from './builder'

/** A converted copy with extra nodes, and object info that knows only the converted ones. */
function withNodes(extra: Workflow['nodes']) {
  const { workflow: copy } = convert(workflow(textToImage()))

  const info = Object.fromEntries(
    copy.nodes.map((node) => {
      return [node.type, {}]
    }),
  )

  copy.nodes.push(...extra)

  return { copy, info }
}

const LOADER = { input: { required: { file: [['b/c.pt', 'a.pt', null]] } } }

describe('findMissing', () => {
  it('names packs and models of running nodes only', () => {
    const { copy, info } = withNodes([
      {
        id: 90,
        type: 'Foo',
        mode: 0,
        properties: { cnr_id: 'foo-pack' },
        widgets_values: ['x.gguf'],
      },
      { id: 91, type: 'Bar', mode: 4, widgets_values: ['off.gguf'] },
      { id: 92, type: 'Loader', mode: 0, widgets_values: ['b\\c.pt', 'gone.pt'] },
    ])

    expect(findMissing(copy, { ...info, Loader: LOADER })).toEqual({
      packs: [{ pack: 'foo-pack', nodes: ['Foo'] }],
      models: ['gone.pt'],
      unchecked: ['x.gguf'],
    })
  })

  it('does not accept a file that only another loader offers', () => {
    const { copy, info } = withNodes([{ id: 90, type: 'Other', mode: 0, widgets_values: ['a.pt'] }])

    const other = { input: { required: { file: [['z.pt']] } } }

    expect(findMissing(copy, { ...info, Loader: LOADER, Other: other }).models).toEqual(['a.pt'])
  })

  it('skips unused subgraphs and everything inside a switched-off one', () => {
    const { copy, info } = withNodes([{ id: 90, type: 'off-graph', mode: 2 }])
    const nodes = [{ id: 1, type: 'Loader', mode: 0, widgets_values: ['gone.pt'] }]

    copy.definitions = {
      subgraphs: [
        { id: 'off-graph', nodes },
        { id: 'unused-graph', nodes },
      ],
    }

    expect(findMissing(copy, { ...info, Loader: LOADER }).models).toEqual([])
  })
})
