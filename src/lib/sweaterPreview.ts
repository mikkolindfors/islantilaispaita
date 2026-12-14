import { hexToRgb, luminance, paletteFromCells, rgbToHex } from './color'
import {
  assignedPlacements,
  normalizeMainColor,
  normalizePlacementGrids,
  normalizeStitchesBelly,
  normalizeStitchesChest,
  normalizeStitchesCollar,
  normalizeStitchesHem,
  normalizeStitchesSleeve,
} from './storage'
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
/** Long sleeves hang beside the body down toward the hem. */
const LEFT_SLEEVE = [
  { x: 236, y: 176 },
  { x: 124, y: 206 },
  { x: 70, y: 742 },
  { x: 146, y: 768 },
  { x: 214, y: 286 },
]
const RIGHT_SLEEVE = LEFT_SLEEVE.map((p) => ({ x: PREVIEW_WIDTH - p.x, y: p.y }))

function filledCells(grid: Grid): string[] {
  return grid.cells.filter((_, i) => !grid.empty?.[i] && !grid.outside?.[i])
}

/** Lightest chart yarn, or a warm neutral when the sweater has no filled stitches. */
export function defaultMainColor(sweater: Sweater): string {
  const palette = paletteFromCells(sweater.grids.flatMap(filledCells))
  if (!palette.length) return FALLBACK_YARN
  return palette.reduce((lightest, entry) =>
    luminance(hexToRgb(entry.hex)) > luminance(hexToRgb(lightest.hex)) ? entry : lightest,
  ).hex
}

/** Stored pääväri, or the default used for older sweaters and unset saves. */
export function yarnFromSweater(sweater: Sweater): string {
  return normalizeMainColor(sweater.mainColor) ?? defaultMainColor(sweater)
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

/** Chart rows stay in the same order as the on-screen knitting chart: top of chart at the top of the band. */
function motifFromGrid(grid: Grid, yarn: string): Motif {
  const rows: string[][] = []
  for (let r = 0; r < grid.rows; r++) {
    const row: string[] = []
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c
      if (grid.outside?.[i] || grid.empty?.[i]) row.push(yarn)
      else row.push((grid.cells[i] ?? yarn).toLowerCase())
    }
    if (row.length) rows.push(row)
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

function bodyBand(y: number, h: number): BandBox {
  return { x: BODY.left - 6, y, w: BODY.right - BODY.left + 12, h }
}

function cuffBoxes(h: number): BandBox[] {
  return [
    { x: 68, y: 742 - h, w: 86, h },
    { x: PREVIEW_WIDTH - 154, y: 742 - h, w: 86, h },
  ]
}

function yokeBoxes(h: number): BandBox[] {
  return [
    bodyBand(YOKE_TOP, h),
    { x: 132, y: 248, w: 86, h: Math.min(h, 56) },
    { x: PREVIEW_WIDTH - 218, y: 248, w: 86, h: Math.min(h, 56) },
  ]
}

/**
 * Front of the sweater shows half the body circumference.
 * Chart width versus that stitch count sets cell size, repeats, and band height.
 */
function stitchSize(stitchesAround: number, bodyWidth: number): number {
  const frontStitches = Math.max(1, stitchesAround / 2)
  return bodyWidth / frontStitches
}

function bandHeightFor(motif: Motif, cell: number, cap: number): number {
  return Math.min(cap, Math.max(cell, motif.rows.length * cell))
}

function drawTiledBand(ctx: CanvasRenderingContext2D, motif: Motif, box: BandBox, cell: number) {
  const rowCount = motif.rows.length
  const colCount = Math.max(1, ...motif.rows.map((row) => row.length))
  const tileW = colCount * cell
  const drawnH = rowCount * cell
  const startY = box.y + Math.max(0, (box.h - drawnH) / 2)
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
        ctx.fillRect(x + c * cell, startY + r * cell, cell + 0.35, cell + 0.35)
      }
    }
  }
  ctx.restore()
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

function maxBandHeight(placement: SweaterPlacement): number {
  if (placement === 'hihan suu') return 54
  if (placement === 'helma') return 72
  if (placement === 'kaulus') return 150
  return 110
}

const YOKE_TOP = BODY.top + 28
/** Belly band sits lower on the torso, closer to the hem. */
const BELLY_Y = 590

function drawPlacement(
  ctx: CanvasRenderingContext2D,
  placement: SweaterPlacement,
  motif: Motif,
  cell: number,
  bandY: number,
) {
  const h = bandHeightFor(motif, cell, maxBandHeight(placement))
  const drawCell = h / Math.max(1, motif.rows.length)
  if (placement === 'kaulus') {
    for (const box of yokeBoxes(h)) drawTiledBand(ctx, motif, box, Math.min(cell, drawCell))
    return
  }
  if (placement === 'rinta') {
    drawTiledBand(ctx, motif, bodyBand(bandY, h), Math.min(cell, drawCell))
    return
  }
  if (placement === 'maha') {
    drawTiledBand(ctx, motif, bodyBand(BELLY_Y, h), Math.min(cell, drawCell))
    return
  }
  if (placement === 'helma') {
    drawTiledBand(ctx, motif, bodyBand(BODY.bottom - h, h), Math.min(cell, drawCell))
    return
  }
  for (const box of cuffBoxes(h)) drawTiledBand(ctx, motif, box, Math.min(cell, drawCell))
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

/** Flat sweater illustration. Each body position uses its assigned chart. */
export function drawSweaterPreview(canvas: HTMLCanvasElement, sweater: Sweater): void {
  canvas.width = PREVIEW_WIDTH
  canvas.height = PREVIEW_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Paidan kuvan piirto epäonnistui.')

  const yarn = yarnFromSweater(sweater)
  const rgb = hexToRgb(yarn)
  const ink = luminance(rgb) < 140 ? shade(yarn, -0.28) : shade(yarn, -0.42)
  const placementGrids = normalizePlacementGrids(sweater.placementGrids, sweater.grids, sweater.placements)
  const placements = assignedPlacements(placementGrids)
  const stitchesChest = normalizeStitchesChest(sweater.stitchesChest ?? sweater.stitchesAround)
  const stitchesBelly = normalizeStitchesBelly(sweater.stitchesBelly ?? sweater.stitchesAround)
  const stitchesHem = normalizeStitchesHem(sweater.stitchesHem ?? sweater.stitchesAround)
  const stitchesSleeve = normalizeStitchesSleeve(sweater.stitchesSleeve)
  const stitchesCollar = normalizeStitchesCollar(sweater.stitchesCollar)
  const body = bodyBand(0, 1)
  const chestCell = stitchSize(stitchesChest, body.w)
  const bellyCell = stitchSize(stitchesBelly, body.w)
  const hemCell = stitchSize(stitchesHem, body.w)
  const collarCell = stitchSize(stitchesCollar, body.w)
  const sleeveCell = stitchSize(stitchesSleeve, cuffBoxes(1)[0]?.w ?? 86)
  const collarGrid = sweater.grids.find((item) => item.id === placementGrids.kaulus)
  const collarMotif = collarGrid ? motifFromGrid(collarGrid, yarn) : null
  const collarHeight = collarMotif ? bandHeightFor(collarMotif, collarCell, maxBandHeight('kaulus')) : 0
  const chestY = YOKE_TOP + collarHeight

  ctx.fillStyle = '#eef3f4'
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT)

  ctx.fillStyle = 'rgba(40, 70, 82, 0.08)'
  ctx.beginPath()
  ctx.ellipse(PREVIEW_WIDTH / 2, 858, 210, 22, 0, 0, Math.PI * 2)
  ctx.fill()

  fillGarment(ctx, yarn, ink)

  ctx.save()
  clipGarment(ctx)
  for (const placement of placements) {
    const grid = sweater.grids.find((item) => item.id === placementGrids[placement])
    if (!grid) continue
    const cell =
      placement === 'kaulus'
        ? collarCell
        : placement === 'hihan suu'
          ? sleeveCell
          : placement === 'rinta'
            ? chestCell
            : placement === 'maha'
              ? bellyCell
              : hemCell
    drawPlacement(ctx, placement, motifFromGrid(grid, yarn), cell, chestY)
  }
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
    ? placements
        .map((item) => {
          const grid = sweater.grids.find((entry) => entry.id === placementGrids[item])
          return grid ? `${PLACEMENT_LABEL[item]}: ${grid.label}` : PLACEMENT_LABEL[item]
        })
        .join(' · ')
    : 'Ei valittuja kuvion paikkoja'
  ctx.fillText(placeText, PREVIEW_WIDTH / 2, 70)
  ctx.font = '600 12px "Nunito Sans", sans-serif'
  ctx.fillText(
    `Rinta ${stitchesChest} · Maha ${stitchesBelly} · Helma ${stitchesHem} · Kaulus ${stitchesCollar} · Hihan suu ${stitchesSleeve}`,
    PREVIEW_WIDTH / 2,
    90,
  )
}

export function renderSweaterPreviewCanvas(sweater: Sweater): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  drawSweaterPreview(canvas, sweater)
  return canvas
}
