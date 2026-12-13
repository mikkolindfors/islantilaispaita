import type { Grid } from '../types'

export type Paint =
  | { kind: 'color'; hex: string }
  | { kind: 'empty' }
  | { kind: 'mark'; mark: 'V' }
  | { kind: 'unmark' }

/** Keep only the decrease letter V. Older VV marks collapse to V. */
export function vOnlyMark(mark: string | undefined): string {
  const text = (mark ?? '').trim().toUpperCase()
  if (text === 'V' || text === 'VV') return 'V'
  return ''
}

export function normalizeMarks(marks: string[] | undefined, count: number): string[] {
  const next = new Array<string>(count).fill('')
  if (!marks) return next
  for (let i = 0; i < count; i++) next[i] = vOnlyMark(marks[i])
  return next
}

export function normalizeGridMarks(grid: Grid): Grid {
  const n = grid.cols * grid.rows
  const marks = normalizeMarks(grid.marks, n)
  if (grid.marks && grid.marks.length === n && grid.marks.every((mark, i) => mark === marks[i])) return grid
  return { ...grid, marks }
}

export type Side = 'before' | 'after'

function bools(grid: Grid, key: 'empty' | 'outside'): boolean[] {
  const src = grid[key]
  const n = grid.cols * grid.rows
  if (src && src.length === n) return src.slice()
  return new Array<boolean>(n).fill(false)
}

function marksOf(grid: Grid): string[] {
  return normalizeMarks(grid.marks, grid.cols * grid.rows)
}

function labelsOf(labels: string[] | undefined, count: number): string[] {
  if (labels && labels.length === count) return labels.slice()
  return Array.from({ length: count }, (_, i) => String(count - i))
}

/** True when labels are integers that step by a constant ±1. */
export function consecutiveStep(labels: string[]): number | null {
  if (labels.length < 2) return null
  const nums = labels.map((label) => Number(label))
  if (nums.some((n) => !Number.isInteger(n))) return null
  const step = nums[1] - nums[0]
  if (step !== 1 && step !== -1) return null
  for (let i = 2; i < nums.length; i++) {
    if (nums[i] - nums[i - 1] !== step) return null
  }
  return step
}

function insertLabel(labels: string[], insertAt: number): string[] {
  const next = labels.slice()
  const step = consecutiveStep(labels)
  if (step == null) {
    const neighbor = labels[Math.min(insertAt, labels.length - 1)] ?? ''
    next.splice(insertAt, 0, neighbor)
    return next
  }
  const nums = labels.map((label) => Number(label))
  let value: number
  if (insertAt <= 0) value = nums[0] - step
  else if (insertAt >= nums.length) value = nums[nums.length - 1] + step
  else value = nums[insertAt - 1] + step
  next.splice(insertAt, 0, String(value))
  // Keep a unique consecutive run after a middle insert.
  const labeled = insertAt > 0 && insertAt < labels.length ? next.map((_, i) => String(Number(next[0]) + step * i)) : next
  return keepAboveZero(labeled, labels)
}

/** Chart numbers usually stay at 1 or above. Shift a run that would drop to 0. */
function keepAboveZero(labels: string[], previous: string[]): string[] {
  const prevNums = previous.map((label) => Number(label))
  const nums = labels.map((label) => Number(label))
  if (prevNums.some((n) => !Number.isInteger(n)) || nums.some((n) => !Number.isInteger(n))) return labels
  if (Math.min(...prevNums) < 1) return labels
  const min = Math.min(...nums)
  if (min >= 1) return labels
  const shift = 1 - min
  return nums.map((n) => String(n + shift))
}

function dropLabel(labels: string[], index: number): string[] {
  const next = labels.filter((_, i) => i !== index)
  const step = consecutiveStep(labels)
  if (step == null || next.length === 0) return next
  return next.map((_, i) => String(Number(next[0]) + step * i))
}

export function paintCell(grid: Grid, index: number, paint: Paint): Grid {
  const n = grid.cols * grid.rows
  if (index < 0 || index >= n) return grid
  const cells = grid.cells.slice()
  const empty = bools(grid, 'empty')
  const outside = bools(grid, 'outside')
  const marks = marksOf(grid)
  const nextOutside = false
  if (paint.kind === 'empty') {
    if (empty[index] && !outside[index]) return grid
    empty[index] = true
    outside[index] = nextOutside
    return { ...grid, cells, empty, outside, marks }
  }
  if (paint.kind === 'mark') {
    if (marks[index] === 'V' && !outside[index]) return grid
    marks[index] = 'V'
    outside[index] = nextOutside
    return { ...grid, cells, empty, outside, marks }
  }
  if (paint.kind === 'unmark') {
    if (!marks[index] && !outside[index]) return grid
    marks[index] = ''
    outside[index] = nextOutside
    return { ...grid, cells, empty, outside, marks }
  }
  const hex = paint.hex.toLowerCase()
  if (!empty[index] && !outside[index] && (cells[index] ?? '').toLowerCase() === hex) return grid
  empty[index] = false
  outside[index] = nextOutside
  cells[index] = hex
  return { ...grid, cells, empty, outside, marks }
}

export function mergeColors(grids: Grid[], from: string[], keep: string): Grid[] {
  const keepHex = keep.toLowerCase()
  const sources = new Set(from.map((hex) => hex.toLowerCase()).filter((hex) => hex !== keepHex))
  if (sources.size === 0) return grids
  return grids.map((grid) => {
    const empty = grid.empty
    const outside = grid.outside
    let changed = false
    const cells = grid.cells.map((cell, i) => {
      if (empty?.[i] || outside?.[i]) return cell
      if (!sources.has(cell.toLowerCase())) return cell
      changed = true
      return keepHex
    })
    return changed ? { ...grid, cells } : grid
  })
}

export function insertRow(grid: Grid, source: number, side: Side): Grid {
  if (source < 0 || source >= grid.rows) return grid
  const insertAt = side === 'before' ? source : source + 1
  const empty = bools(grid, 'empty')
  const outside = bools(grid, 'outside')
  const marks = marksOf(grid)
  const cells = grid.cells.slice()
  const rowEmpty = empty.slice(source * grid.cols, source * grid.cols + grid.cols)
  const rowOutside = outside.slice(source * grid.cols, source * grid.cols + grid.cols)
  const rowMarks = marks.slice(source * grid.cols, source * grid.cols + grid.cols)
  const rowCells = cells.slice(source * grid.cols, source * grid.cols + grid.cols)
  empty.splice(insertAt * grid.cols, 0, ...rowEmpty)
  outside.splice(insertAt * grid.cols, 0, ...rowOutside)
  marks.splice(insertAt * grid.cols, 0, ...rowMarks)
  cells.splice(insertAt * grid.cols, 0, ...rowCells)
  const rowLabels = insertLabel(labelsOf(grid.rowLabels, grid.rows), insertAt)
  return {
    ...grid,
    rows: grid.rows + 1,
    cells,
    empty,
    outside,
    marks,
    rowLabels,
    colLabels: labelsOf(grid.colLabels, grid.cols),
  }
}

export function insertCol(grid: Grid, source: number, side: Side): Grid {
  if (source < 0 || source >= grid.cols) return grid
  const insertAt = side === 'before' ? source : source + 1
  const empty = bools(grid, 'empty')
  const outside = bools(grid, 'outside')
  const marks = marksOf(grid)
  const cells: string[] = []
  const nextEmpty: boolean[] = []
  const nextOutside: boolean[] = []
  const nextMarks: string[] = []
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c
      if (c === insertAt) {
        const src = r * grid.cols + source
        cells.push(grid.cells[src] ?? '#ddd')
        nextEmpty.push(empty[src] ?? false)
        nextOutside.push(outside[src] ?? false)
        nextMarks.push(marks[src] ?? '')
      }
      cells.push(grid.cells[i] ?? '#ddd')
      nextEmpty.push(empty[i] ?? false)
      nextOutside.push(outside[i] ?? false)
      nextMarks.push(marks[i] ?? '')
    }
    if (insertAt === grid.cols) {
      const src = r * grid.cols + source
      cells.push(grid.cells[src] ?? '#ddd')
      nextEmpty.push(empty[src] ?? false)
      nextOutside.push(outside[src] ?? false)
      nextMarks.push(marks[src] ?? '')
    }
  }
  return {
    ...grid,
    cols: grid.cols + 1,
    cells,
    empty: nextEmpty,
    outside: nextOutside,
    marks: nextMarks,
    rowLabels: labelsOf(grid.rowLabels, grid.rows),
    colLabels: insertLabel(labelsOf(grid.colLabels, grid.cols), insertAt),
  }
}

export function removeRow(grid: Grid, index: number): Grid {
  if (grid.rows <= 1 || index < 0 || index >= grid.rows) return grid
  const start = index * grid.cols
  const end = start + grid.cols
  return {
    ...grid,
    rows: grid.rows - 1,
    cells: [...grid.cells.slice(0, start), ...grid.cells.slice(end)],
    empty: [...bools(grid, 'empty').slice(0, start), ...bools(grid, 'empty').slice(end)],
    outside: [...bools(grid, 'outside').slice(0, start), ...bools(grid, 'outside').slice(end)],
    marks: [...marksOf(grid).slice(0, start), ...marksOf(grid).slice(end)],
    rowLabels: dropLabel(labelsOf(grid.rowLabels, grid.rows), index),
    colLabels: labelsOf(grid.colLabels, grid.cols),
  }
}

export function removeCol(grid: Grid, index: number): Grid {
  if (grid.cols <= 1 || index < 0 || index >= grid.cols) return grid
  const cells: string[] = []
  const empty: boolean[] = []
  const outside: boolean[] = []
  const marks: string[] = []
  const srcEmpty = bools(grid, 'empty')
  const srcOutside = bools(grid, 'outside')
  const srcMarks = marksOf(grid)
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      if (c === index) continue
      const i = r * grid.cols + c
      cells.push(grid.cells[i] ?? '#ddd')
      empty.push(srcEmpty[i] ?? false)
      outside.push(srcOutside[i] ?? false)
      marks.push(srcMarks[i] ?? '')
    }
  }
  return {
    ...grid,
    cols: grid.cols - 1,
    cells,
    empty,
    outside,
    marks,
    rowLabels: labelsOf(grid.rowLabels, grid.rows),
    colLabels: dropLabel(labelsOf(grid.colLabels, grid.cols), index),
  }
}
