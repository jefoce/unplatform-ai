import { describe, expect, it } from 'vitest'

import { discoverModels, discoverRepo } from '../scripts/models/package-models.mjs'

describe('discoverModels', () => {
  it('uses the full search and keeps ONNX repos', async () => {
    const lines: string[] = []

    const body = [
      {
        id: 'a/b',
        tags: ['license:mit'],
        siblings: [
          { rfilename: 'm.onnx', size: 1048576 },
          { rfilename: 'm.onnx_data', size: 2097152 },
          { rfilename: 'README.md' },
        ],
      },
      { id: 'a/c', siblings: [] },
    ]

    await discoverModels({
      terms: ['realesrgan'],
      sources: [{ id: 'realesr-x4plus', resolved: false }],
      fetcher: async (input: string | URL | Request) => {
        expect(String(input)).toBe(
          'https://huggingface.co/api/models?search=realesrgan&limit=50&full=true&blobs=true',
        )

        return new Response(JSON.stringify(body), { status: 200 })
      },
      out: (line: string) => {
        lines.push(line)
      },
    })

    expect(lines).toEqual([
      '[models] discover realesrgan http=200 repos=2 candidates=1',
      '[models] a/b downloads=0 license=mit gated=no onnx=m.onnx 1.0 MB (1048576 bytes), m.onnx_data 2.0 MB (2097152 bytes)',
      '[models] suggest sources.json realesr-x4plus: repo a/b, files m.onnx, m.onnx_data',
    ])
  })

  it('prints no hits when a term matches nothing', async () => {
    const lines: string[] = []

    await discoverModels({
      terms: ['sam2.1'],
      fetcher: async () => {
        return new Response(JSON.stringify([{ id: 'a/c', siblings: [] }]), { status: 200 })
      },
      out: (line: string) => {
        lines.push(line)
      },
    })

    expect(lines).toEqual([
      '[models] discover sam2.1 http=200 repos=1 candidates=0',
      'no hits for sam2.1 (http 200, 1 repos reviewed)',
    ])
  })
})

describe('discoverRepo', () => {
  it('prints the repo with every sibling', async () => {
    const lines: string[] = []

    await discoverRepo({
      repoId: 'onnx-community/sam2.1-hiera-tiny-ONNX',
      fetcher: async (input: string | URL | Request) => {
        expect(String(input)).toBe(
          'https://huggingface.co/api/models/onnx-community/sam2.1-hiera-tiny-ONNX?full=true&blobs=true',
        )

        return new Response(
          JSON.stringify({
            id: 'onnx-community/sam2.1-hiera-tiny-ONNX',
            tags: ['license:apache-2.0'],
            gated: false,
            siblings: [
              { rfilename: 'encoder.onnx_data', size: 2097152 },
              { rfilename: 'README.md' },
              { rfilename: 'encoder.onnx', size: 1048576 },
            ],
          }),
          { status: 200 },
        )
      },
      out: (line: string) => {
        lines.push(line)
      },
    })

    expect(lines).toEqual([
      '[models] repo onnx-community/sam2.1-hiera-tiny-ONNX license=apache-2.0 gated=no files=2 http=200',
      '[models]   encoder.onnx 1.0 MB (1048576 bytes)',
      '[models]   encoder.onnx_data 2.0 MB (2097152 bytes)',
      '[models]   onnx total 3.0 MB (3145728 bytes)',
    ])
  })

  it('flags fp32 and quantized variants', async () => {
    const lines: string[] = []

    await discoverRepo({
      repoId: 'a/b',
      fetcher: async () => {
        return new Response(
          JSON.stringify({
            id: 'a/b',
            siblings: [
              { rfilename: 'fp32/model.onnx', size: 1048576 },
              { rfilename: 'int8/model.onnx', size: 524288 },
            ],
          }),
          { status: 200 },
        )
      },
      out: (line: string) => {
        lines.push(line)
      },
    })

    expect(lines).toContain('[models]   variants fp32 and quantized')
  })
})
