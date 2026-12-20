export type Grid = {
  id: string
  label: string
  cols: number
  rows: number
  /** Row-major hex colors, length cols * rows. */
  cells: string[]
  /** True when the stitch cell is cleared. Shown as a gap: no fill and no cell edges. */
  empty?: boolean[]
  /** True when the cell is outside the drawn chart (taper / missing square). */
  outside?: boolean[]
  /** Decrease mark. Only the letter V is stored; empty string if none. */
  marks?: string[]
  /** Printed row numbers, top to bottom. After a row/column edit these are consecutive from 1 at the bottom. */
  rowLabels?: string[]
  /** Column numbers, left to right. Always right-to-left: rightmost is 1. */
  colLabels?: string[]
  /** When true, the on-screen grid is collapsed so the palette is easier to reach. */
  collapsed?: boolean
}

/** Where a chart motif may wrap on the sweater preview. */
export const SWEATER_PLACEMENTS = ['pohja', 'kaulus', 'rinta ylä', 'rinta ala', 'maha', 'helma', 'hihan suu'] as const

export type SweaterPlacement = (typeof SWEATER_PLACEMENTS)[number]

export type Sweater = {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  grids: Grid[]
  /** Motif wrap locations for the sweater preview. Omitted on older saves. */
  placements?: SweaterPlacement[]
  /** One grid id per body position. A grid may be reused; each position has at most one grid. */
  placementGrids?: Partial<Record<SweaterPlacement, string>>
  /** Base yarn color for plain sweater areas. Omitted until the user picks one. */
  mainColor?: string
  /** Legacy shared body circumference. Used as fallback when a placement count is missing. */
  stitchesAround?: number
  /** Stitch count around the upper chest (rinta ylä). Default 240 when omitted. Valid range 20–300. Older saves used this for the single chest band. */
  stitchesChest?: number
  /** Stitch count around the lower chest (rinta ala). Default 240 when omitted. Valid range 20–300. */
  stitchesChestLower?: number
  /** Stitch count around the belly (maha). Default 240 when omitted. Valid range 20–300. */
  stitchesBelly?: number
  /** Stitch count around the hem (helma). Default 240 when omitted. Valid range 20–300. */
  stitchesHem?: number
  /** Stitch count around the sleeve cuff. Default 48 when omitted. Valid range 20–300. */
  stitchesSleeve?: number
  /** Stitch count around the collar / yoke. Default 96 when omitted. Valid range 20–300. */
  stitchesCollar?: number
  /** Stitch count for the Pohja fill. Default 240 when omitted. Valid range 20–300. Missing Pohja chart uses the base color. */
  stitchesPohja?: number
  /** Extra palette colors added by the user before they are painted into a grid. */
  extraColors?: string[]
  /** When true, the Paidan kuva section is collapsed: placements and preview hidden. */
  previewCollapsed?: boolean
}

export type StoreData = {
  version: 1
  sweaters: Sweater[]
}
