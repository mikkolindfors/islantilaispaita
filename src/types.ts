export type Grid = {
  id: string
  label: string
  cols: number
  rows: number
  /** Row-major hex colors, length cols * rows. */
  cells: string[]
}

export type Sweater = {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  grids: Grid[]
}

export type StoreData = {
  version: 1
  sweaters: Sweater[]
}
