import { hexToRgb, luminance } from './color'
import { knittingColLabels, vOnlyMark } from './gridEdit'
import type { Grid } from '../types'

export type GridMetrics = {
  rowLabels: string[]
  colLabels: string[]
  cell: number
  padL: number
  padB: number
  padT: number
  padR: number
}

export function labelsOrFallback(labels: string[] | undefined, count: number): string[] {
  if (labels && labels.length === count && labels.some(Boolean)) return labels
  return Array.from({ length: count }, (_, i) => String(count - i))
}

export function contrastInk(hex: string): string {
  const rgb = hexToRgb(hex)
  return luminance(rgb) < 150 ? '#f7fbfc' : '#1c3038'
}

export function gridMetrics(grid: Grid, cellSize?: number): GridMetrics {
  const rowLabels = labelsOrFallback(grid.rowLabels, grid.rows)
  const colLabels = knittingColLabels(grid.cols)
  const cell = cellSize ?? (grid.cols > 24 ? 14 : grid.cols > 14 ? 18 : 22)
  if (cellSize == null) {
    return {
      rowLabels,
      colLabels,
      cell,
      padL: Math.max(28, 10 + Math.max(1, ...rowLabels.map((s) => s.length)) * 9),
      padB: 22,
      padT: 6,
      padR: 6,
    }
  }
  const labelPx = Math.max(11, Math.round(cell * 0.5))
  const padL = Math.max(Math.round(cell * 1.25), 10 + Math.max(1, ...rowLabels.map((s) => s.length)) * Math.round(labelPx * 0.82))
  const padB = Math.max(22, Math.round(cell * 1.2))
  const padT = Math.max(6, Math.round(cell * 0.28))
  const padR = Math.max(6, Math.round(cell * 0.28))
  return { rowLabels, colLabels, cell, padL, padB, padT, padR }
}

export function gridPixelSize(grid: Grid, cellSize?: number): { width: number; height: number; metrics: GridMetrics } {
  const metrics = gridMetrics(grid, cellSize)
  return {
    width: metrics.padL + grid.cols * metrics.cell + metrics.padR,
    height: metrics.padT + grid.rows * metrics.cell + metrics.padB,
    metrics,
  }
}

/** Draw the same chart the on-screen canvas uses: colors, empty gaps, marks, and numbering. */
export function drawGrid(ctx: CanvasRenderingContext2D, grid: Grid, cellSize?: number): GridMetrics {
  const { rowLabels, colLabels, cell, padL, padB, padT, padR } = gridMetrics(grid, cellSize)
  const width = padL + grid.cols * cell + padR
  const height = padT + grid.rows * cell + padB
  const labelFont = cellSize == null ? 11 : Math.max(11, Math.round(cell * 0.5))
  ctx.fillStyle = '#f7fbfc'
  ctx.fillRect(0, 0, width, height)
  ctx.font = `600 ${labelFont}px "Nunito Sans", sans-serif`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#3d5560'
  for (let r = 0; r < grid.rows; r++) {
    ctx.fillText(rowLabels[r] ?? '', padL - 6, padT + r * cell + cell / 2)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let c = 0; c < grid.cols; c++) {
    ctx.fillText(colLabels[c] ?? '', padL + c * cell + cell / 2, padT + grid.rows * cell + 5)
  }
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c
      if (grid.outside?.[i]) continue
      const x = padL + c * cell
      const y = padT + r * cell
      const empty = Boolean(grid.empty?.[i])
      // Cleared stitches are gaps: no fill and no cell edges. Neighboring filled stitches keep theirs.
      if (!empty) {
        ctx.fillStyle = grid.cells[i] ?? '#ddd'
        ctx.fillRect(x, y, cell, cell)
        ctx.strokeStyle = 'rgba(40, 58, 66, 0.35)'
        ctx.lineWidth = Math.max(1, cell / 22)
        ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1)
      }
      const mark = vOnlyMark(grid.marks?.[i])
      if (mark) {
        const fill = empty ? '#f7fbfc' : (grid.cells[i] ?? '#ddd')
        const ink = contrastInk(fill)
        ctx.font = `700 ${Math.max(10, Math.round(cell * 0.64))}px "Nunito Sans", sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.lineWidth = Math.max(3, cell * 0.14)
        ctx.strokeStyle = ink === '#f7fbfc' ? 'rgba(20, 32, 38, 0.85)' : 'rgba(247, 251, 252, 0.9)'
        ctx.strokeText(mark, x + cell / 2, y + cell / 2 + 0.5)
        ctx.fillStyle = ink
        ctx.fillText(mark, x + cell / 2, y + cell / 2 + 0.5)
      }
    }
  }
  return { rowLabels, colLabels, cell, padL, padB, padT, padR }
}

export function renderGridCanvas(grid: Grid, cellSize?: number): HTMLCanvasElement {
  const { width, height } = gridPixelSize(grid, cellSize)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Ruudukon piirto epäonnistui.')
  drawGrid(ctx, grid, cellSize)
  return canvas
}
