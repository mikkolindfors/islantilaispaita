import { normalizeSweater, uid } from './storage'
import type { Sweater } from '../types'

const FORMAT = 'islantilaispaita'
const MARK_BEGIN = 'ISLANTILAISPAITA-V1:'
const MARK_END = ':ISLANTILAISPAITA-V1'

type PdfPayload = {
  format: typeof FORMAT
  version: 1 | 2
  sweater: Sweater
}

export class PdfImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PdfImportError'
  }
}

/** Compact machine-readable sweater payload for a PDF comment and embedded file. */
export function encodeSweaterPayload(sweater: Sweater): string {
  const payload: PdfPayload = {
    format: FORMAT,
    version: 2,
    sweater: {
      id: sweater.id,
      name: sweater.name,
      createdAt: sweater.createdAt,
      updatedAt: sweater.updatedAt,
      grids: sweater.grids,
      placements: sweater.placements,
      placementGrids: sweater.placementGrids,
      mainColor: sweater.mainColor,
      stitchesChest: sweater.stitchesChest,
      stitchesChestLower: sweater.stitchesChestLower,
      stitchesBelly: sweater.stitchesBelly,
      stitchesHem: sweater.stitchesHem,
      stitchesSleeve: sweater.stitchesSleeve,
      stitchesCollar: sweater.stitchesCollar,
      stitchesPohja: sweater.stitchesPohja,
      extraColors: sweater.extraColors,
      previewCollapsed: sweater.previewCollapsed,
    },
  }
  return bytesToBase64(new TextEncoder().encode(JSON.stringify(payload)))
}

/** Reconstruct a new local sweater from an exported PDF. */
export function sweaterFromPdfBytes(bytes: Uint8Array): Sweater {
  if (!bytes.length || latin1(bytes.subarray(0, 5)) !== '%PDF-') {
    throw new PdfImportError('Tiedosto ei ole PDF.')
  }
  const encoded = extractPayload(bytes)
  if (!encoded) {
    throw new PdfImportError('Tästä PDF:stä ei löytynyt paidan tietoja. Tuo PDF, joka on ladattu tästä sovelluksesta.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(base64ToBytes(encoded)))
  } catch {
    throw new PdfImportError('PDF:n paidan tiedot olivat rikki.')
  }
  const sweater = payloadSweater(parsed)
  if (!sweater) {
    throw new PdfImportError('PDF:n paidan tiedot olivat puutteelliset.')
  }
  return cloneImportedSweater(sweater)
}

function payloadSweater(parsed: unknown): Sweater | null {
  if (!parsed || typeof parsed !== 'object') return null
  const raw = parsed as Partial<PdfPayload> & Partial<Sweater>
  const source = raw.format === FORMAT && raw.sweater && typeof raw.sweater === 'object' ? raw.sweater : raw
  if (!source || typeof source !== 'object' || !Array.isArray((source as Sweater).grids)) return null
  return normalizeSweater(source as Sweater)
}

function cloneImportedSweater(source: Sweater): Sweater {
  const idMap = new Map<string, string>()
  const grids = source.grids.map((grid) => {
    const id = uid()
    idMap.set(grid.id, id)
    return { ...grid, id }
  })
  const placementGrids: Sweater['placementGrids'] = {}
  if (source.placementGrids) {
    for (const [placement, gridId] of Object.entries(source.placementGrids)) {
      const nextId = gridId ? idMap.get(gridId) : undefined
      if (nextId) placementGrids[placement as keyof typeof placementGrids] = nextId
    }
  }
  const now = Date.now()
  return normalizeSweater({
    ...source,
    id: uid(),
    createdAt: now,
    updatedAt: now,
    grids,
    placementGrids,
  })
}

function extractPayload(bytes: Uint8Array): string | null {
  const text = latin1(bytes)
  const start = text.indexOf(MARK_BEGIN)
  const end = text.indexOf(MARK_END, start + MARK_BEGIN.length)
  if (start >= 0 && end > start) {
    const chunk = text.slice(start + MARK_BEGIN.length, end)
    const encoded = chunk.replace(/[%\s]/g, '')
    if (encoded) return encoded
  }
  return null
}

function latin1(bytes: Uint8Array): string {
  let text = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    text += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return text
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

function base64ToBytes(encoded: string): Uint8Array {
  const bin = atob(encoded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
