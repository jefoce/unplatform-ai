'use client'

import { isNil } from 'lodash-es'

import { engineGradeOf, type Grade, isNeutralGrade } from '@/core/grade/grade'
import { bakedTable } from '@/core/grade/grade-cube'
import { createGradeWorker, type GradeWorker } from '@/features/tools/grade/grade-worker'
import { toastError } from '@/lib/notify'

/** Old tables go first. A drag makes a new one on every move. */
const TABLES_MAX = 24

export interface GradeTable {
  key: string
  colors: Float32Array<ArrayBuffer>
}

let sharedWorker: GradeWorker | null = null

/** One worker for every table and look of the timeline. It starts with the first grade. */
export function timelineGradeWorker(): GradeWorker {
  sharedWorker ??= createGradeWorker({
    onReady: () => {},
    onFail: (error) => {
      sharedWorker = null
      toastError(error)
    },
  })

  return sharedWorker
}

/**
 * Color tables of the grades on screen. While a new one is made the last one of the clip stays,
 * so a slider moves the picture without a flash.
 */
export class GradeTables {
  private readonly tables = new Map<string, GradeTable>()
  private readonly shown = new Map<string, GradeTable>()
  private readonly wanted = new Map<string, Grade>()
  private readonly onReady: () => void
  private isBusy = false

  constructor(onReady: () => void) {
    this.onReady = onReady
  }

  tableOf(clipId: string, grade: Grade | null): GradeTable | null {
    if (isNil(grade) || isNeutralGrade(grade)) {
      this.shown.delete(clipId)

      return null
    }

    const table = this.tables.get(JSON.stringify(grade))

    if (isNil(table)) {
      this.wanted.set(clipId, grade)
      void this.work()

      return this.shown.get(clipId) ?? null
    }

    this.shown.set(clipId, table)

    return table
  }

  /** One at a time, and only the newest wish of every clip, so a fast drag never piles up. */
  private async work(): Promise<void> {
    if (this.isBusy) {
      return
    }

    this.isBusy = true

    try {
      let [next] = this.wanted

      while (!isNil(next)) {
        const [clipId, grade] = next

        this.wanted.delete(clipId)
        await this.make(grade)
        this.onReady()
        next = [...this.wanted][0]
      }
    } catch (error) {
      toastError(error)
    } finally {
      this.isBusy = false
    }
  }

  private async make(grade: Grade): Promise<void> {
    const engine = engineGradeOf(grade)
    const key = JSON.stringify(grade)
    const table = await timelineGradeWorker().table(engine)

    this.tables.set(key, { key, colors: bakedTable(table, engine.strength) })

    const [oldest] = this.tables.keys()

    if (this.tables.size > TABLES_MAX && !isNil(oldest)) {
      this.tables.delete(oldest)
    }
  }
}
