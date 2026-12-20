import { normalizeGridColLabels, normalizeGridMarks } from './gridEdit'
import { SWEATER_PLACEMENTS, type Grid, type StoreData, type Sweater, type SweaterPlacement } from '../types'

const KEY = 'islantilaispaita.v1'

const empty = (): StoreData => ({ version: 1, sweaters: [] })

export function loadStore(): StoreData {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as StoreData
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.sweaters)) return empty()
    return {
      version: 1,
      sweaters: parsed.sweaters.map((sweater) => normalizeSweater(sweater)),
    }
  } catch {
    return empty()
  }
}

/** Normalize a stored or imported sweater so grids, placements, and colors are usable. */
export function normalizeSweater(sweater: Sweater): Sweater {
  const mainColor = normalizeMainColor(sweater.mainColor)
  const grids = Array.isArray(sweater.grids)
    ? sweater.grids.map((grid) => normalizeGrid(grid)).filter((grid): grid is Grid => Boolean(grid))
    : []
  const extraColors = normalizeExtraColors(sweater.extraColors)
  return {
    ...sweater,
    id: typeof sweater.id === 'string' && sweater.id ? sweater.id : uid(),
    name: typeof sweater.name === 'string' && sweater.name.trim() ? sweater.name.trim() : 'Tuotu paita',
    createdAt: Number.isFinite(sweater.createdAt) ? sweater.createdAt : Date.now(),
    updatedAt: Number.isFinite(sweater.updatedAt) ? sweater.updatedAt : Date.now(),
    placements: normalizePlacements(sweater.placements),
    placementGrids: normalizePlacementGrids(sweater.placementGrids, grids, sweater.placements),
    stitchesChest: normalizeStitchesChest(sweater.stitchesChest ?? sweater.stitchesAround),
    stitchesChestLower: normalizeStitchesChestLower(
      sweater.stitchesChestLower ?? sweater.stitchesChest ?? sweater.stitchesAround,
    ),
    stitchesBelly: normalizeStitchesBelly(sweater.stitchesBelly ?? sweater.stitchesAround),
    stitchesHem: normalizeStitchesHem(sweater.stitchesHem ?? sweater.stitchesAround),
    stitchesSleeve: normalizeStitchesSleeve(sweater.stitchesSleeve),
    stitchesCollar: normalizeStitchesCollar(sweater.stitchesCollar),
    stitchesPohja: normalizeStitchesPohja(sweater.stitchesPohja ?? sweater.stitchesAround),
    previewCollapsed: Boolean(sweater.previewCollapsed),
    ...(mainColor ? { mainColor } : { mainColor: undefined }),
    extraColors,
    grids,
  }
}

function normalizeGrid(grid: unknown): Grid | null {
  if (!grid || typeof grid !== 'object') return null
  const raw = grid as Partial<Grid>
  const cols = Math.max(1, Math.round(Number(raw.cols) || 0))
  const rows = Math.max(1, Math.round(Number(raw.rows) || 0))
  if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols > 400 || rows > 400) return null
  const n = cols * rows
  const cells = Array.isArray(raw.cells) ? raw.cells.map((cell) => (typeof cell === 'string' ? cell.toLowerCase() : '#f7fbfc')) : []
  while (cells.length < n) cells.push('#f7fbfc')
  const bools = (value: unknown): boolean[] | undefined => {
    if (!Array.isArray(value)) return undefined
    const next = new Array<boolean>(n).fill(false)
    for (let i = 0; i < n; i++) next[i] = Boolean(value[i])
    return next
  }
  const labels = (value: unknown): string[] | undefined => {
    if (!Array.isArray(value)) return undefined
    return value.map((item) => (typeof item === 'string' || typeof item === 'number' ? String(item) : ''))
  }
  const marks = Array.isArray(raw.marks) ? raw.marks.map((mark) => (typeof mark === 'string' ? mark : '')) : undefined
  const next: Grid = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : 'Ruudukko',
    cols,
    rows,
    cells: cells.slice(0, n),
    empty: bools(raw.empty),
    outside: bools(raw.outside),
    marks,
    rowLabels: labels(raw.rowLabels),
    colLabels: labels(raw.colLabels),
    collapsed: Boolean(raw.collapsed),
  }
  return normalizeGridColLabels(normalizeGridMarks(next))
}

/** Unique normalized hex colors kept on the sweater palette. */
export function normalizeExtraColors(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const next: string[] = []
  for (const item of value) {
    const hex = normalizeMainColor(item)
    if (hex && !next.includes(hex)) next.push(hex)
  }
  return next
}

export function saveStore(data: StoreData): void {
  localStorage.setItem(KEY, JSON.stringify(data))
}

export function uid(): string {
  if (crypto.randomUUID) return crypto.randomUUID()
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function touch(sweater: Sweater): Sweater {
  return { ...sweater, updatedAt: Date.now() }
}

const PLACEMENT_SET = new Set<string>(SWEATER_PLACEMENTS)

/** Accept a stored hex yarn color. Invalid or missing values stay unset. */
export function normalizeMainColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const raw = value.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw
  if (/^[0-9a-f]{6}$/.test(raw)) return `#${raw}`
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`
  }
  return undefined
}

export const DEFAULT_STITCHES_AROUND = 240
export const DEFAULT_STITCHES_CHEST = 240
export const DEFAULT_STITCHES_CHEST_LOWER = 240
export const DEFAULT_STITCHES_BELLY = 240
export const DEFAULT_STITCHES_HEM = 240
export const DEFAULT_STITCHES_SLEEVE = 48
export const DEFAULT_STITCHES_COLLAR = 96
export const DEFAULT_STITCHES_POHJA = 240
export const MIN_PLACEMENT_STITCHES = 20
export const MAX_PLACEMENT_STITCHES = 300

/** Older saves stored one chest band as `rinta`. Keep that motif on the upper chest. */
const LEGACY_CHEST_PLACEMENT = 'rinta'

function canonicalPlacement(value: unknown): SweaterPlacement | null {
  if (typeof value !== 'string') return null
  if (value === LEGACY_CHEST_PLACEMENT) return 'rinta ylä'
  if (!PLACEMENT_SET.has(value)) return null
  return value as SweaterPlacement
}

/** Keep known wrap locations. Older saves without the field start with the yoke. */
export function normalizePlacements(value: unknown): SweaterPlacement[] {
  if (!Array.isArray(value)) return ['kaulus']
  const next: SweaterPlacement[] = []
  for (const item of value) {
    const placement = canonicalPlacement(item)
    if (!placement || next.includes(placement)) continue
    next.push(placement)
  }
  return next
}

function normalizeStitchCount(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

/** Legacy shared body circumference. Invalid or missing values use 240. */
export function normalizeStitchesAround(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_AROUND, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/** Upper chest (rinta ylä) circumference. Invalid or missing values use 240. */
export function normalizeStitchesChest(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_CHEST, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/** Lower chest (rinta ala) circumference. Invalid or missing values use 240. */
export function normalizeStitchesChestLower(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_CHEST_LOWER, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/** Belly (maha) circumference. Invalid or missing values use 240. */
export function normalizeStitchesBelly(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_BELLY, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/** Hem (helma) circumference. Invalid or missing values use 240. */
export function normalizeStitchesHem(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_HEM, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/** Sleeve cuff circumference. Invalid or missing values use 48. */
export function normalizeStitchesSleeve(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_SLEEVE, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/** Collar / yoke circumference. Invalid or missing values use 96. */
export function normalizeStitchesCollar(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_COLLAR, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/** Pohja fill circumference. Invalid or missing values use 240. */
export function normalizeStitchesPohja(value: unknown): number {
  return normalizeStitchCount(value, DEFAULT_STITCHES_POHJA, MIN_PLACEMENT_STITCHES, MAX_PLACEMENT_STITCHES)
}

/**
 * One grid per body position. Older saves that only stored global placements
 * assign the first grid to each of those positions.
 */
export function normalizePlacementGrids(
  value: unknown,
  grids: Grid[],
  legacyPlacements?: unknown,
): Partial<Record<SweaterPlacement, string>> {
  const ids = new Set(grids.map((grid) => grid.id))
  const next: Partial<Record<SweaterPlacement, string>> = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const raw = value as Record<string, unknown>
    for (const placement of SWEATER_PLACEMENTS) {
      const gridId = raw[placement]
      if (typeof gridId === 'string' && ids.has(gridId)) next[placement] = gridId
    }
    const legacyChest = raw[LEGACY_CHEST_PLACEMENT]
    if (!next['rinta ylä'] && typeof legacyChest === 'string' && ids.has(legacyChest)) {
      next['rinta ylä'] = legacyChest
    }
    return next
  }
  const fallback = grids[0]?.id
  if (!fallback) return next
  for (const placement of normalizePlacements(legacyPlacements)) next[placement] = fallback
  return next
}

export function assignedPlacements(
  placementGrids: Partial<Record<SweaterPlacement, string>> | undefined,
): SweaterPlacement[] {
  return SWEATER_PLACEMENTS.filter((placement) => Boolean(placementGrids?.[placement]))
}
