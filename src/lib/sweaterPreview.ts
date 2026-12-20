import { hexToRgb, luminance, paletteFromCells, rgbToHex } from './color'
import {
  assignedPlacements,
  normalizeMainColor,
  normalizePlacementGrids,
  normalizeStitchesBelly,
  normalizeStitchesChest,
  normalizeStitchesChestLower,
  normalizeStitchesCollar,
  normalizeStitchesHem,
  normalizeStitchesPohja,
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
    { x: 132, y: YOKE_TOP, w: 86, h },
    { x: PREVIEW_WIDTH - 218, y: YOKE_TOP, w: 86, h },
  ]
}

/**
 * Front of the sweater shows half the body circumference.
 * Cell size comes only from this placement’s stitch count and band width.
 * Motif column count versus that stitch count then sets how many repeats wrap.
 */
function stitchSize(stitchesAround: number, bandWidth: number): number {
  const frontStitches = Math.max(1, stitchesAround / 2)
  return bandWidth / frontStitches
}

function bandHeightFor(motif: Motif, cell: number): number {
  return Math.max(cell, motif.rows.length * cell)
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

/** Tile a motif across a box in both directions so it can fill the garment. */
function drawTiledFill(ctx: CanvasRenderingContext2D, motif: Motif, box: BandBox, cell: number) {
  const rowCount = motif.rows.length
  const colCount = Math.max(1, ...motif.rows.map((row) => row.length))
  const tileW = colCount * cell
  const tileH = rowCount * cell
  const startX = box.x - ((tileW - (box.w % tileW || tileW)) / 2)
  const startY = box.y - ((tileH - (box.h % tileH || tileH)) / 2)
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
  ctx.imageSmoothingEnabled = false
  for (let y = startY; y < box.y + box.h; y += tileH) {
    for (let x = startX; x < box.x + box.w; x += tileW) {
      for (let r = 0; r < rowCount; r++) {
        const row = motif.rows[r]
        for (let c = 0; c < row.length; c++) {
          ctx.fillStyle = row[c] ?? motif.yarn
          ctx.fillRect(x + c * cell, y + r * cell, cell + 0.35, cell + 0.35)
        }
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

const YOKE_TOP = BODY.top + 28
/** Belly band sits lower on the torso, closer to the hem. */
const BELLY_Y = 590
const BAND_GAP = 10

function placementCell(placement: SweaterPlacement, stitches: number, bodyWidth: number, cuffWidth: number): number {
  return stitchSize(stitches, placement === 'hihan suu' ? cuffWidth : bodyWidth)
}

const BAND_PLACEMENTS: SweaterPlacement[] = ['kaulus', 'rinta ylä', 'rinta ala', 'maha', 'helma', 'hihan suu']

function placementMotif(
  sweater: Sweater,
  placementGrids: Partial<Record<SweaterPlacement, string>>,
  placement: SweaterPlacement,
  yarn: string,
): Motif | null {
  const grid = sweater.grids.find((item) => item.id === placementGrids[placement])
  return grid ? motifFromGrid(grid, yarn) : null
}

function bellyBandY(upperBottom: number, bellyHeight: number, hemTop: number | null): number {
  let y = Math.max(BELLY_Y, upperBottom + BAND_GAP)
  if (hemTop != null) {
    const maxY = hemTop - BAND_GAP - bellyHeight
    if (y > maxY) y = Math.max(upperBottom + BAND_GAP, maxY)
  }
  return y
}

function drawPlacement(
  ctx: CanvasRenderingContext2D,
  placement: SweaterPlacement,
  motif: Motif,
  cell: number,
  bandY: number,
) {
  const h = bandHeightFor(motif, cell)
  if (placement === 'kaulus') {
    for (const box of yokeBoxes(h)) drawTiledBand(ctx, motif, box, cell)
    return
  }
  if (placement === 'rinta ylä' || placement === 'rinta ala' || placement === 'maha' || placement === 'helma') {
    drawTiledBand(ctx, motif, bodyBand(bandY, h), cell)
    return
  }
  for (const box of cuffBoxes(h)) drawTiledBand(ctx, motif, box, cell)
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
  pohja: 'Pohja',
  kaulus: 'Kaulus',
  'rinta ylä': 'Rinta ylä',
  'rinta ala': 'Rinta ala',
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
  const stitchesChestLower = normalizeStitchesChestLower(
    sweater.stitchesChestLower ?? sweater.stitchesChest ?? sweater.stitchesAround,
  )
  const stitchesBelly = normalizeStitchesBelly(sweater.stitchesBelly ?? sweater.stitchesAround)
  const stitchesHem = normalizeStitchesHem(sweater.stitchesHem ?? sweater.stitchesAround)
  const stitchesSleeve = normalizeStitchesSleeve(sweater.stitchesSleeve)
  const stitchesCollar = normalizeStitchesCollar(sweater.stitchesCollar)
  const stitchesPohja = normalizeStitchesPohja(sweater.stitchesPohja ?? sweater.stitchesAround)
  const body = bodyBand(0, 1)
  const cuffWidth = cuffBoxes(1)[0]?.w ?? 86
  const chestUpperCell = placementCell('rinta ylä', stitchesChest, body.w, cuffWidth)
  const chestLowerCell = placementCell('rinta ala', stitchesChestLower, body.w, cuffWidth)
  const bellyCell = placementCell('maha', stitchesBelly, body.w, cuffWidth)
  const hemCell = placementCell('helma', stitchesHem, body.w, cuffWidth)
  const collarCell = placementCell('kaulus', stitchesCollar, body.w, cuffWidth)
  const sleeveCell = placementCell('hihan suu', stitchesSleeve, body.w, cuffWidth)
  const pohjaCell = placementCell('pohja', stitchesPohja, body.w, cuffWidth)
  const collarMotif = placementMotif(sweater, placementGrids, 'kaulus', yarn)
  const chestUpperMotif = placementMotif(sweater, placementGrids, 'rinta ylä', yarn)
  const chestLowerMotif = placementMotif(sweater, placementGrids, 'rinta ala', yarn)
  const bellyMotif = placementMotif(sweater, placementGrids, 'maha', yarn)
  const hemMotif = placementMotif(sweater, placementGrids, 'helma', yarn)
  const pohjaMotif = placementMotif(sweater, placementGrids, 'pohja', yarn)
  const collarHeight = collarMotif ? bandHeightFor(collarMotif, collarCell) : 0
  const chestUpperHeight = chestUpperMotif ? bandHeightFor(chestUpperMotif, chestUpperCell) : 0
  const chestLowerHeight = chestLowerMotif ? bandHeightFor(chestLowerMotif, chestLowerCell) : 0
  const bellyHeight = bellyMotif ? bandHeightFor(bellyMotif, bellyCell) : 0
  const hemHeight = hemMotif ? bandHeightFor(hemMotif, hemCell) : 0
  const chestUpperY = YOKE_TOP + collarHeight
  /** Lower chest sits directly under the upper chest, with no base-color gap. */
  const chestLowerY = chestUpperY + chestUpperHeight
  const upperBottom = chestLowerY + chestLowerHeight
  const hemY = BODY.bottom - hemHeight
  const bellyY = bellyBandY(upperBottom, bellyHeight, hemMotif ? hemY : null)

  ctx.fillStyle = '#eef3f4'
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT)

  ctx.fillStyle = 'rgba(40, 70, 82, 0.08)'
  ctx.beginPath()
  ctx.ellipse(PREVIEW_WIDTH / 2, 858, 210, 22, 0, 0, Math.PI * 2)
  ctx.fill()

  fillGarment(ctx, yarn, ink)

  ctx.save()
  clipGarment(ctx)
  if (pohjaMotif) {
    drawTiledFill(ctx, pohjaMotif, { x: 0, y: 0, w: PREVIEW_WIDTH, h: PREVIEW_HEIGHT }, pohjaCell)
  }
  for (const placement of placements) {
    if (!BAND_PLACEMENTS.includes(placement)) continue
    const grid = sweater.grids.find((item) => item.id === placementGrids[placement])
    if (!grid) continue
    const cell =
      placement === 'kaulus'
        ? collarCell
        : placement === 'hihan suu'
          ? sleeveCell
          : placement === 'rinta ylä'
            ? chestUpperCell
            : placement === 'rinta ala'
              ? chestLowerCell
              : placement === 'maha'
                ? bellyCell
                : hemCell
    const bandY =
      placement === 'rinta ylä'
        ? chestUpperY
        : placement === 'rinta ala'
          ? chestLowerY
          : placement === 'maha'
            ? bellyY
            : placement === 'helma'
              ? hemY
              : YOKE_TOP
    drawPlacement(ctx, placement, motifFromGrid(grid, yarn), cell, bandY)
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
    `Pohja ${stitchesPohja} · Rinta ylä ${stitchesChest} · Rinta ala ${stitchesChestLower} · Maha ${stitchesBelly} · Helma ${stitchesHem} · Kaulus ${stitchesCollar} · Hihan suu ${stitchesSleeve}`,
    PREVIEW_WIDTH / 2,
    90,
  )
}

export function renderSweaterPreviewCanvas(sweater: Sweater): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  drawSweaterPreview(canvas, sweater)
  return canvas
}
