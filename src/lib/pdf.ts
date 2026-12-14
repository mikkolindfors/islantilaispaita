import type { Grid, Sweater } from '../types'
import { renderGridCanvas } from './gridDraw'
import { encodeSweaterPayload } from './pdfPayload'
import { PREVIEW_HEIGHT, PREVIEW_WIDTH, renderSweaterPreviewCanvas } from './sweaterPreview'

const A4_SHORT = 595.28
const A4_LONG = 841.89
const PAGE_MARGIN = 48
const HEADER_H = 58
const FOOTER_H = 28
const MAX_FILL = 0.8
const PRINT_SCALE = 2.4

type PageImage = {
  jpeg: Uint8Array
  imgW: number
  imgH: number
  pageW: number
  pageH: number
}

export function pdfFileName(name: string): string {
  const base = name
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  return `${base || 'paita'}-kaaviot.pdf`
}

export async function downloadSweaterPdf(sweater: Sweater): Promise<void> {
  if (!sweater.grids.length) throw new Error('Ei ruudukoita tulostettavaksi.')
  await document.fonts.ready
  const total = sweater.grids.length + 1
  const pages: PageImage[] = [await renderPreviewPage(sweater, total)]
  for (let i = 0; i < sweater.grids.length; i++) {
    pages.push(await renderPage(sweater, sweater.grids[i], i + 1, total))
    // renderPage prints index + 1, so the first grid is page 2 after the preview.
  }
  const pdfBytes = buildPdf(pages, encodeSweaterPayload(sweater))
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = pdfFileName(sweater.name)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

async function renderPreviewPage(sweater: Sweater, total: number): Promise<PageImage> {
  const pageW = A4_SHORT
  const pageH = A4_LONG
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(pageW * PRINT_SCALE)
  canvas.height = Math.round(pageH * PRINT_SCALE)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('PDF-sivun piirto epäonnistui.')
  ctx.scale(PRINT_SCALE, PRINT_SCALE)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, pageW, pageH)

  const innerW = pageW - PAGE_MARGIN * 2
  const innerH = pageH - PAGE_MARGIN * 2 - HEADER_H - FOOTER_H
  const preview = renderSweaterPreviewCanvas(sweater)
  const scale = Math.min((innerW * MAX_FILL) / PREVIEW_WIDTH, (innerH * MAX_FILL) / PREVIEW_HEIGHT)
  const drawW = PREVIEW_WIDTH * scale
  const drawH = PREVIEW_HEIGHT * scale
  const x = PAGE_MARGIN + (innerW - drawW) / 2
  const y = PAGE_MARGIN + HEADER_H + (innerH - drawH) / 2

  ctx.fillStyle = '#1c3038'
  ctx.font = '700 16px "Nunito Sans", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(clipText(ctx, sweater.name, innerW), PAGE_MARGIN, PAGE_MARGIN + 18)
  ctx.fillStyle = '#3d5560'
  ctx.font = '600 13px "Nunito Sans", sans-serif'
  ctx.fillText('Paidan kuva', PAGE_MARGIN, PAGE_MARGIN + 38)

  ctx.imageSmoothingEnabled = true
  ctx.drawImage(preview, x, y, drawW, drawH)

  ctx.fillStyle = '#5a7380'
  ctx.font = '600 11px "Nunito Sans", sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(`1 / ${total}`, pageW - PAGE_MARGIN, pageH - PAGE_MARGIN + 4)

  const jpeg = await canvasToJpeg(canvas)
  return { jpeg, imgW: canvas.width, imgH: canvas.height, pageW, pageH }
}

async function renderPage(sweater: Sweater, grid: Grid, index: number, total: number): Promise<PageImage> {
  const landscape = grid.cols > grid.rows * 1.15
  const pageW = landscape ? A4_LONG : A4_SHORT
  const pageH = landscape ? A4_SHORT : A4_LONG
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(pageW * PRINT_SCALE)
  canvas.height = Math.round(pageH * PRINT_SCALE)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('PDF-sivun piirto epäonnistui.')
  ctx.scale(PRINT_SCALE, PRINT_SCALE)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, pageW, pageH)

  const innerW = pageW - PAGE_MARGIN * 2
  const innerH = pageH - PAGE_MARGIN * 2 - HEADER_H - FOOTER_H
  const boxW = innerW * MAX_FILL
  const boxH = innerH * MAX_FILL

  const probe = renderGridCanvas(grid)
  const cell = Math.max(8, Math.min(36, Math.floor(Math.min(boxW / Math.max(1, grid.cols), boxH / Math.max(1, grid.rows)))))
  const chart = cell === 18 ? probe : renderGridCanvas(grid, cell)
  const scale = Math.min(boxW / chart.width, boxH / chart.height)
  const drawW = chart.width * scale
  const drawH = chart.height * scale
  const x = PAGE_MARGIN + (innerW - drawW) / 2
  const y = PAGE_MARGIN + HEADER_H + (innerH - drawH) / 2

  ctx.fillStyle = '#1c3038'
  ctx.font = '700 16px "Nunito Sans", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(clipText(ctx, sweater.name, innerW), PAGE_MARGIN, PAGE_MARGIN + 18)
  ctx.fillStyle = '#3d5560'
  ctx.font = '600 13px "Nunito Sans", sans-serif'
  ctx.fillText(clipText(ctx, grid.label, innerW), PAGE_MARGIN, PAGE_MARGIN + 38)

  ctx.imageSmoothingEnabled = false
  ctx.drawImage(chart, x, y, drawW, drawH)

  ctx.fillStyle = '#5a7380'
  ctx.font = '600 11px "Nunito Sans", sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(`${index + 1} / ${total}`, pageW - PAGE_MARGIN, pageH - PAGE_MARGIN + 4)

  const jpeg = await canvasToJpeg(canvas)
  return { jpeg, imgW: canvas.width, imgH: canvas.height, pageW, pageH }
}

function clipText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let next = text
  while (next.length > 1 && ctx.measureText(`${next}…`).width > maxWidth) next = next.slice(0, -1)
  return `${next}…`
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('PDF-kuvan luonti epäonnistui.'))
          return
        }
        void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject)
      },
      'image/jpeg',
      0.92,
    )
  })
}

function wrapBase64(encoded: string): string {
  const lines: string[] = []
  for (let i = 0; i < encoded.length; i += 76) lines.push(encoded.slice(i, i + 76))
  return lines.join('\n')
}

function buildPdf(pages: PageImage[], payloadBase64: string): Uint8Array {
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets = [0]
  let size = 0

  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk
    parts.push(bytes)
    size += bytes.length
  }

  const startObj = (id: number) => {
    offsets[id] = size
    push(`${id} 0 obj\n`)
  }

  const payloadBody = wrapBase64(payloadBase64)
  const commentLines = payloadBody.split('\n').map((line) => `%${line}`).join('\n')
  push('%PDF-1.4\n')
  push(`%ISLANTILAISPAITA-V1:\n${commentLines}\n%:ISLANTILAISPAITA-V1\n`)

  const pageCount = pages.length
  const pageIds = pages.map((_, i) => 3 + i * 3)
  const kids = pageIds.map((id) => `${id} 0 R`).join(' ')
  const namesId = 3 + pageCount * 3
  const filespecId = namesId + 1
  const embeddedId = namesId + 2
  const infoId = namesId + 3
  const embedded = encoder.encode(`ISLANTILAISPAITA-V1:\n${payloadBody}\n:ISLANTILAISPAITA-V1`)

  startObj(1)
  push(`<< /Type /Catalog /Pages 2 0 R /Names ${namesId} 0 R >>\nendobj\n`)
  startObj(2)
  push(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>\nendobj\n`)

  pages.forEach((page, i) => {
    const pageId = 3 + i * 3
    const contentId = pageId + 1
    const imageId = pageId + 2
    const content = `q\n${page.pageW.toFixed(2)} 0 0 ${page.pageH.toFixed(2)} 0 0 cm\n/Im${i} Do\nQ\n`

    startObj(pageId)
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.pageW.toFixed(2)} ${page.pageH.toFixed(2)}] /Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    )
    startObj(contentId)
    push(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`)
    startObj(imageId)
    push(
      `<< /Type /XObject /Subtype /Image /Width ${page.imgW} /Height ${page.imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
    )
    push(page.jpeg)
    push('\nendstream\nendobj\n')
  })

  startObj(namesId)
  push(`<< /EmbeddedFiles << /Names [(islantilaispaita.json) ${filespecId} 0 R] >> >>\nendobj\n`)
  startObj(filespecId)
  push(
    `<< /Type /Filespec /F (islantilaispaita.json) /UF (islantilaispaita.json) /EF << /F ${embeddedId} 0 R >> /Desc (Islantilaispaita sweater data) >>\nendobj\n`,
  )
  startObj(embeddedId)
  push(
    `<< /Type /EmbeddedFile /Subtype /application#2Fjson /Length ${embedded.length} /Params << /Size ${embedded.length} >> >>\nstream\n`,
  )
  push(embedded)
  push('\nendstream\nendobj\n')
  startObj(infoId)
  push('<< /Producer (Islantilaispaita) /Creator (Islantilaispaita) /Title (Islantilaispaita kaaviot) >>\nendobj\n')

  const xrefAt = size
  const objCount = infoId
  push(`xref\n0 ${objCount + 1}\n`)
  push('0000000000 65535 f \n')
  for (let id = 1; id <= objCount; id++) {
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  }
  push(`trailer\n<< /Size ${objCount + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`)

  const out = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
