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

/** Knitting rows: top label is the row count, bottom row is 1. */
export function knittingRowLabels(rows: number): string[] {
  const count = Math.max(0, rows)
  return Array.from({ length: count }, (_, i) => String(count - i))
}

/** Knitting columns run right to left: leftmost is the column count, rightmost is 1. */
export function knittingColLabels(cols: number): string[] {
  const count = Math.max(0, cols)
  return Array.from({ length: count }, (_, i) => String(count - i))
}

/** After a row or column add/remove, restart consecutive numbering from 1. */
export function renumberGrid(grid: Grid): Grid {
  return {
    ...grid,
    rowLabels: knittingRowLabels(grid.rows),
    colLabels: knittingColLabels(grid.cols),
  }
}

/** Stored/displayed columns always run right to left from 1. */
export function normalizeGridColLabels(grid: Grid): Grid {
  const colLabels = knittingColLabels(grid.cols)
  if (grid.colLabels && grid.colLabels.length === colLabels.length && grid.colLabels.every((label, i) => label === colLabels[i])) {
    return grid
  }
  return { ...grid, colLabels }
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
  return renumberGrid({
    ...grid,
    rows: grid.rows + 1,
    cells,
    empty,
    outside,
    marks,
  })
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
  return renumberGrid({
    ...grid,
    cols: grid.cols + 1,
    cells,
    empty: nextEmpty,
    outside: nextOutside,
    marks: nextMarks,
  })
}

export function removeRow(grid: Grid, index: number): Grid {
  if (grid.rows <= 1 || index < 0 || index >= grid.rows) return grid
  const start = index * grid.cols
  const end = start + grid.cols
  return renumberGrid({
    ...grid,
    rows: grid.rows - 1,
    cells: [...grid.cells.slice(0, start), ...grid.cells.slice(end)],
    empty: [...bools(grid, 'empty').slice(0, start), ...bools(grid, 'empty').slice(end)],
    outside: [...bools(grid, 'outside').slice(0, start), ...bools(grid, 'outside').slice(end)],
    marks: [...marksOf(grid).slice(0, start), ...marksOf(grid).slice(end)],
  })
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
  return renumberGrid({
    ...grid,
    cols: grid.cols - 1,
    cells,
    empty,
    outside,
    marks,
  })
}
