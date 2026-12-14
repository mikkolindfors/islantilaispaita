import { hexToRgb, luminance, paletteFromCells, rgbToHex } from './color'
import { normalizePlacements } from './storage'
import type { Grid, Sweater, SweaterPlacement } from '../types'

export const PREVIEW_WIDTH = 720
export const PREVIEW_HEIGHT = 900

const FALLBACK_YARN = '#c9bba8'

type Motif = {
  rows: string[][]
  yarn: string
}

type BandBox = { x: number; y: number; w: number; h: number }

const BODY = { left: 228, right: 492, top: 168, bottom: 828 }
const LEFT_SLEEVE = [
  { x: 248, y: 172 },
  { x: 112, y: 258 },
  { x: 86, y: 438 },
  { x: 168, y: 456 },
  { x: 236, y: 276 },
]
const RIGHT_SLEEVE = LEFT_SLEEVE.map((p) => ({ x: PREVIEW_WIDTH - p.x, y: p.y }))

function filledCells(grid: Grid): string[] {
  return grid.cells.filter((_, i) => !grid.empty?.[i] && !grid.outside?.[i])
}

export function yarnFromSweater(sweater: Sweater): string {
  const palette = paletteFromCells(sweater.grids.flatMap(filledCells))
  return palette[0]?.hex ?? FALLBACK_YARN
}

function shade(hex: string, amount: number): string {
  const rgb = hexToRgb(hex)
  const t = amount >= 0 ? 255 : 0
  const p = Math.min(1, Math.abs(amount))
  return rgbToHex({
    r: rgb.r + (t - rgb.r) * p,
    g: rgb.g + (t - rgb.g) * p,
    b: rgb.b + (t - rgb.b) * p,
  })
}

function motifFromSweater(sweater: Sweater, yarn: string): Motif {
  const rows: string[][] = []
  for (const grid of sweater.grids) {
    for (let r = 0; r < grid.rows; r++) {
      const row: string[] = []
      for (let c = 0; c < grid.cols; c++) {
        const i = r * grid.cols + c
        if (grid.outside?.[i] || grid.empty?.[i]) row.push(yarn)
        else row.push((grid.cells[i] ?? yarn).toLowerCase())
      }
      if (row.length) rows.push(row)
    }
  }
  if (!rows.length) rows.push([yarn])
  return { rows, yarn }
}

function polygonPath(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[]) {
  ctx.beginPath()
  points.forEach((point, i) => {
    if (i === 0) ctx.moveTo(point.x, point.y)
    else ctx.lineTo(point.x, point.y)
  })
  ctx.closePath()
}

function bodyPath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(BODY.left + 18, BODY.top)
  ctx.quadraticCurveTo((BODY.left + BODY.right) / 2, BODY.top - 18, BODY.right - 18, BODY.top)
  ctx.lineTo(BODY.right, BODY.top + 78)
  ctx.lineTo(BODY.right + 10, BODY.bottom - 18)
  ctx.quadraticCurveTo(BODY.right + 8, BODY.bottom, BODY.right - 16, BODY.bottom)
  ctx.lineTo(BODY.left + 16, BODY.bottom)
  ctx.quadraticCurveTo(BODY.left - 8, BODY.bottom, BODY.left - 10, BODY.bottom - 18)
  ctx.lineTo(BODY.left, BODY.top + 78)
  ctx.closePath()
}

function neckPath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.ellipse((BODY.left + BODY.right) / 2, BODY.top - 2, 46, 30, 0, 0, Math.PI * 2)
}

function fillGarment(ctx: CanvasRenderingContext2D, yarn: string, ink: string) {
  ctx.fillStyle = yarn
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  polygonPath(ctx, LEFT_SLEEVE)
  ctx.fill()
  ctx.stroke()
  polygonPath(ctx, RIGHT_SLEEVE)
  ctx.fill()
  ctx.stroke()
  bodyPath(ctx)
  ctx.fill()
  ctx.stroke()
}

function drawTiledBand(ctx: CanvasRenderingContext2D, motif: Motif, box: BandBox) {
  const rowCount = motif.rows.length
  const colCount = Math.max(1, ...motif.rows.map((row) => row.length))
  const cell = Math.max(2.2, box.h / Math.max(1, rowCount))
  const tileW = colCount * cell
  const startX = box.x - ((tileW - (box.w % tileW || tileW)) / 2)
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
  ctx.imageSmoothingEnabled = false
  for (let x = startX; x < box.x + box.w; x += tileW) {
    for (let r = 0; r < rowCount; r++) {
      const row = motif.rows[r]
      for (let c = 0; c < row.length; c++) {
        ctx.fillStyle = row[c] ?? motif.yarn
        ctx.fillRect(x + c * cell, box.y + r * cell, cell + 0.4, cell + 0.4)
      }
    }
  }
  ctx.restore()
}

function bandHeight(rows: number, cap: number): number {
  return Math.min(cap, Math.max(34, rows * 3.4))
}

function bodyBand(y: number, h: number): BandBox {
  return { x: BODY.left - 6, y, w: BODY.right - BODY.left + 12, h }
}

function cuffBoxes(): BandBox[] {
  return [
    { x: 84, y: 392, w: 92, h: 62 },
    { x: PREVIEW_WIDTH - 176, y: 392, w: 92, h: 62 },
  ]
}

function yokeBoxes(h: number): BandBox[] {
  return [
    bodyBand(BODY.top + 28, h),
    { x: 168, y: 248, w: 78, h: Math.min(h, 48) },
    { x: PREVIEW_WIDTH - 246, y: 248, w: 78, h: Math.min(h, 48) },
  ]
}

function clipGarment(ctx: CanvasRenderingContext2D) {
  const left = new Path2D()
  LEFT_SLEEVE.forEach((p, i) => (i === 0 ? left.moveTo(p.x, p.y) : left.lineTo(p.x, p.y)))
  left.closePath()
  const right = new Path2D()
  RIGHT_SLEEVE.forEach((p, i) => (i === 0 ? right.moveTo(p.x, p.y) : right.lineTo(p.x, p.y)))
  right.closePath()
  const body = new Path2D()
  body.moveTo(BODY.left + 18, BODY.top)
  body.quadraticCurveTo((BODY.left + BODY.right) / 2, BODY.top - 18, BODY.right - 18, BODY.top)
  body.lineTo(BODY.right, BODY.top + 78)
  body.lineTo(BODY.right + 10, BODY.bottom - 18)
  body.quadraticCurveTo(BODY.right + 8, BODY.bottom, BODY.right - 16, BODY.bottom)
  body.lineTo(BODY.left + 16, BODY.bottom)
  body.quadraticCurveTo(BODY.left - 8, BODY.bottom, BODY.left - 10, BODY.bottom - 18)
  body.lineTo(BODY.left, BODY.top + 78)
  body.closePath()
  const garment = new Path2D()
  garment.addPath(left)
  garment.addPath(right)
  garment.addPath(body)
  ctx.clip(garment)
}

function drawPlacement(
  ctx: CanvasRenderingContext2D,
  placement: SweaterPlacement,
  motif: Motif,
) {
  const h = bandHeight(motif.rows.length, placement === 'hihan suu' ? 62 : placement === 'helma' ? 58 : 78)
  if (placement === 'kaulus') {
    for (const box of yokeBoxes(h)) drawTiledBand(ctx, motif, box)
    return
  }
  if (placement === 'rinta') {
    drawTiledBand(ctx, motif, bodyBand(318, h))
    return
  }
  if (placement === 'maha') {
    drawTiledBand(ctx, motif, bodyBand(478, h))
    return
  }
  if (placement === 'helma') {
    drawTiledBand(ctx, motif, bodyBand(BODY.bottom - h, h))
    return
  }
  for (const box of cuffBoxes()) drawTiledBand(ctx, motif, { ...box, h })
}

function outlineGarment(ctx: CanvasRenderingContext2D, ink: string) {
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  polygonPath(ctx, LEFT_SLEEVE)
  ctx.stroke()
  polygonPath(ctx, RIGHT_SLEEVE)
  ctx.stroke()
  bodyPath(ctx)
  ctx.stroke()
  ctx.strokeStyle = shade(ink, -0.05)
  ctx.lineWidth = 2.4
  neckPath(ctx)
  ctx.stroke()
}

const PLACEMENT_LABEL: Record<SweaterPlacement, string> = {
  kaulus: 'Kaulus',
  rinta: 'Rinta',
  maha: 'Maha',
  helma: 'Helma',
  'hihan suu': 'Hihan suu',
}

/** Flat sweater illustration with repeating chart bands at the chosen wrap locations. */
export function drawSweaterPreview(canvas: HTMLCanvasElement, sweater: Sweater): void {
  canvas.width = PREVIEW_WIDTH
  canvas.height = PREVIEW_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Paidan kuvan piirto epäonnistui.')

  const yarn = yarnFromSweater(sweater)
  const rgb = hexToRgb(yarn)
  const ink = luminance(rgb) < 140 ? shade(yarn, -0.28) : shade(yarn, -0.42)
  const motif = motifFromSweater(sweater, yarn)
  const placements = normalizePlacements(sweater.placements)

  ctx.fillStyle = '#eef3f4'
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT)

  ctx.fillStyle = 'rgba(40, 70, 82, 0.08)'
  ctx.beginPath()
  ctx.ellipse(PREVIEW_WIDTH / 2, 858, 210, 22, 0, 0, Math.PI * 2)
  ctx.fill()

  fillGarment(ctx, yarn, ink)

  ctx.save()
  clipGarment(ctx)
  for (const placement of placements) drawPlacement(ctx, placement, motif)
  ctx.restore()

  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  neckPath(ctx)
  ctx.fill()
  ctx.restore()

  outlineGarment(ctx, ink)

  ctx.fillStyle = '#3d5560'
  ctx.font = '700 18px "Nunito Sans", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(sweater.name, PREVIEW_WIDTH / 2, 46)
  ctx.font = '600 14px "Nunito Sans", sans-serif'
  const placeText = placements.length
    ? placements.map((item) => PLACEMENT_LABEL[item]).join(' · ')
    : 'Ei valittuja kuvion paikkoja'
  ctx.fillText(placeText, PREVIEW_WIDTH / 2, 70)
}

export function renderSweaterPreviewCanvas(sweater: Sweater): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  drawSweaterPreview(canvas, sweater)
  return canvas
}
