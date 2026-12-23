import { EventEmitter } from 'node:events'
import fs from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import { stopChild } from './e2e/lib/stop-child.mjs'

const WORKFLOW = '.github/workflows/checks.yml'
const SERVER = 'tests/e2e/lib/server.mjs'
const CASE_DIR = 'tests/e2e/cases'
const DEFAULT_CASE_WIDTHS = [1440]

/**
 * Widths the case files declare, with the run.mjs default for a file that omits them.
 */
function caseWidths(): number[] {
  const widths = new Set<number>()

  for (const name of fs.readdirSync(CASE_DIR)) {
    if (!name.endsWith('.mjs')) {
      continue
    }

    const source = fs.readFileSync(`${CASE_DIR}/${name}`, 'utf8')
    const match = /^export const widths = \[([^\]]*)\]/m.exec(source)

    const declared =
      match === null
        ? DEFAULT_CASE_WIDTHS
        : (match[1] ?? '').split(',').map((part) => {
            return Number(part.trim())
          })

    for (const width of declared) {
      widths.add(width)
    }
  }

  return [...widths]
}

function matrixWidths(job: string): number[] {
  const widths = new Set<number>()

  for (const match of job.matchAll(/^\s+- width: (\d+)$/gmu)) {
    widths.add(Number(match[1]))
  }

  return [...widths]
}

function jobBlock(name: string, file = WORKFLOW): string {
  const lines = fs.readFileSync(file, 'utf8').split('\n')

  const start = lines.findIndex((line) => {
    return line === `  ${name}:`
  })

  if (start === -1) {
    throw new Error(`No ${name} job`)
  }

  const next = lines.findIndex((line, index) => {
    return index > start && /^  \S/.test(line)
  })

  const end = next === -1 ? lines.length : next

  return lines.slice(start, end).join('\n')
}

function stepBlock(job: string, name: string): string {
  const lines = job.split('\n')

  const start = lines.findIndex((line) => {
    return line === `      - name: ${name}`
  })

  if (start === -1) {
    throw new Error(`No ${name} step`)
  }

  const next = lines.findIndex((line, index) => {
    return index > start && line.startsWith('      - ')
  })

  const end = next === -1 ? lines.length : next

  return lines.slice(start, end).join('\n')
}

describe('linux e2e parts', () => {
  const job = jobBlock('e2e-parts')
  const buildJob = jobBlock('e2e-build')
  const finalJob = jobBlock('e2e')
  const run = stepBlock(job, 'End-to-end flows')
  const upload = stepBlock(job, 'Upload e2e artifacts')
  const download = stepBlock(job, 'Download build')
  const docs = fs.readFileSync('docs/DEVELOPMENT.md', 'utf8')

  it('names each part after the width and part count', () => {
    expect(job).toContain(
      'name: e2e (${{ matrix.width }} part ${{ matrix.part }}/${{ matrix.parts }})',
    )
  })

  it('runs four parts at 1440 and three at 2560 without fail-fast', () => {
    expect(matrixWidths(job)).toEqual([1440, 2560])
    expect(job.match(/^\s+parts: 4$/gmu)).toHaveLength(4)
    expect(job.match(/^\s+parts: 3$/gmu)).toHaveLength(3)

    const available = new Set(caseWidths())

    for (const width of matrixWidths(job)) {
      expect(available.has(width), `no case runs at ${String(width)}`).toBe(true)
    }

    expect(job).toContain('fail-fast: false')
  })

  it('times out after 35 minutes', () => {
    expect(job).toContain('timeout-minutes: 35')
  })

  it('runs three shards per part', () => {
    expect(job).toContain("E2E_SHARDS: '3'")
  })

  it('runs one width part through bash', () => {
    expect(run).toContain('shell: bash')

    expect(run).toContain(
      'run: node tests/e2e/run.mjs --width=${{ matrix.width }} --part=${{ matrix.part }}/${{ matrix.parts }}',
    )

    expect(run).toContain(
      'E2E_TMPDIR: ${{ runner.temp }}/e2e-${{ matrix.width }}-p${{ matrix.part }}',
    )
  })

  it('builds once and downloads the build into each part', () => {
    expect(buildJob).toContain('name: e2e-build')
    expect(buildJob).toContain('Upload build')
    expect(buildJob).toContain('name: e2e-build')
    expect(buildJob).toContain('.next/standalone')
    expect(buildJob).toContain('include-hidden-files: true')
    expect(job).toContain('needs: [e2e-build, ffmpeg]')
    expect(download).toContain('name: e2e-build')
    expect(download).toContain('path: .next')
    expect(run).toContain("E2E_SKIP_BUILD: '1'")
  })

  it('uploads the temp dir and log on every run', () => {
    expect(upload).toContain('if: always()')
    expect(upload).toContain('name: e2e-${{ matrix.width }}-p${{ matrix.part }}')
    expect(upload).toContain('${{ runner.temp }}/e2e-${{ matrix.width }}-p${{ matrix.part }}.log')
  })

  it('keeps one stable final check that fails when any part fails', () => {
    expect(finalJob).toContain('name: e2e')
    expect(finalJob).toContain('needs: [e2e-build, e2e-parts]')
    expect(finalJob).toContain('needs.e2e-parts.result')
    expect(finalJob).toContain('exit 1')
    expect(finalJob).toContain('if: always()')
  })

  it('documents the part names and timings baseline', () => {
    expect(docs).toContain('e2e (<width> part <part>/<parts>)')
    expect(docs).toContain('e2e-<width>-p<part>')
    expect(docs).toContain('tests/e2e/timings.json')
  })
})

describe('e2e build time scale', () => {
  it.each(['e2e-build', 'perf', 'e2e-windows'])('%s build inlines the time scale', (name) => {
    const build = stepBlock(jobBlock(name), 'Build')

    expect(build).toContain("NEXT_PUBLIC_E2E_TIME_SCALE: '6'")
  })
})

describe('e2e-windows image case', () => {
  const job = jobBlock('e2e-windows')
  const step = stepBlock(job, 'Image first open')

  it('times out after 15 minutes', () => {
    expect(job).toContain('timeout-minutes: 15')
  })

  it('runs under bash', () => {
    expect(step).toContain('shell: bash')
  })

  it('runs the e2e script directly', () => {
    expect(step).toContain('run: node tests/e2e/run.mjs --case=image-first')
  })
})

describe('windows staged runtime', () => {
  const build = jobBlock('build', '.github/workflows/release.yml')
  const cargoTest = stepBlock(build, 'Cargo test')
  const step = stepBlock(build, 'Staged server has one onnxruntime.dll')
  const extract = stepBlock(build, 'Unpack the staged server with the app extractor')
  const smoke = stepBlock(build, 'Engines start from the extracted server')

  it('checks the staged archive after desktop:prepare on Windows', () => {
    expect(step).toContain("if: runner.os == 'Windows'")
    expect(step).toContain('node scripts/check-staged-onnxruntime.mjs')
  })

  it('fails the cargo test on warnings on every OS', () => {
    expect(cargoTest).toContain('RUSTFLAGS')
    expect(cargoTest).toContain('-D warnings')
  })

  it('unpacks the archive with the Rust extractor', () => {
    expect(extract).toContain("if: runner.os == 'Windows'")

    expect(extract).toContain(
      'UPAI_STAGED_ARCHIVE: ${{ github.workspace }}/src-tauri/resources/server-archive/server.tar.zst',
    )

    expect(extract).toContain('UPAI_EXTRACT_DIR')
    expect(extract).toContain('extracts_the_staged_archive')
    expect(extract).toContain('RUSTFLAGS')
    expect(extract).toContain('-D warnings')
  })

  it('runs the isolated engine smoke against the extracted server', () => {
    expect(smoke).toContain("if: runner.os == 'Windows'")
    expect(smoke).toContain('scripts/engines-smoke.mjs --built')
    expect(smoke).toContain('${{ runner.temp }}/staged-runtime')
  })

  it('runs the full engine smoke in the checks Windows job', () => {
    const windows = jobBlock('windows')
    const checksSmoke = stepBlock(windows, 'Engines start from the extracted server')

    expect(windows).toContain('pnpm desktop:prepare')
    expect(checksSmoke).toContain('node scripts/engines-smoke.mjs --built')
    expect(checksSmoke).toContain('${{ runner.temp }}/staged-runtime')
    expect(checksSmoke).not.toContain('--start-only')
  })
})

describe('protocol pack checkout', () => {
  it('checks out full history so the SOURCE commit is present', () => {
    for (const name of ['checks', 'windows']) {
      const step = stepBlock(jobBlock(name), 'Check out the protocol pack')

      expect(step).toContain('repository: jefoce/unplatform-ai-provider-node')
      expect(step).toContain('path: pack-repo')
      expect(step).toContain('fetch-depth: 0')
      expect(step).toContain('ref: ${{ env.PACK_REF }}')
    }
  })

  it('pins the pack ref once in the workflow env', () => {
    const source = fs.readFileSync(WORKFLOW, 'utf8')
    const definitions = source.match(/^\s*PACK_REF:/gm) ?? []

    expect(definitions).toHaveLength(1)
  })
})

describe('e2e server start command', () => {
  const source = fs.readFileSync(SERVER, 'utf8')

  it('does not start through a shell', () => {
    expect(source).not.toContain("shell: process.platform === 'win32'")
  })

  it('runs the standalone server directly on every platform', () => {
    expect(source).toContain('process.execPath')
    expect(source).toContain("path.join(STANDALONE_DIR, 'server.js')")
    expect(source).not.toContain('npm_execpath')
    expect(source).not.toContain('ComSpec')
  })
})

class FakeChild extends EventEmitter {
  pid = 4321
  exitCode: number | null = null
  signalCode: string | null = null
  stdin = { destroy: vi.fn() }
  stdout = { destroy: vi.fn() }
  stderr = { destroy: vi.fn() }
  kill = vi.fn()

  scheduleExit(): void {
    setTimeout(() => {
      this.exitCode = 0
      this.emit('exit', 0, null)
    }, 0)
  }
}

describe('stopChild on Windows', () => {
  it('kills the process tree and waits for the exit', async () => {
    const child = new FakeChild()

    const spawnFn = vi.fn((_command: string, _args: string[], _options: object) => {
      child.scheduleExit()
    })

    await stopChild({ child, platform: 'win32', spawnFn })

    expect(spawnFn).toHaveBeenCalledWith('taskkill', ['/pid', '4321', '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    })

    expect(spawnFn.mock.calls[0]?.[2]).not.toHaveProperty('shell')
    expect(child.kill).not.toHaveBeenCalled()
    expect(child.stdin.destroy).toHaveBeenCalled()
    expect(child.stdout.destroy).toHaveBeenCalled()
    expect(child.stderr.destroy).toHaveBeenCalled()
  })
})
