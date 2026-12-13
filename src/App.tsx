import { useEffect, useMemo, useRef, useState } from 'react'
import { fileToImageData, detectCharts } from './lib/detect'
import { hexToRgb, luminance, paletteFromCells, unifyPalette } from './lib/color'
import { loadStore, saveStore, touch, uid } from './lib/storage'
import type { Grid, Sweater } from './types'

function routeFromHash(): { page: 'list' } | { page: 'sweater'; id: string } {
  const hash = window.location.hash.replace(/^#/, '')
  const match = hash.match(/^\/paita\/([^/]+)/)
  if (match) return { page: 'sweater', id: decodeURIComponent(match[1]) }
  return { page: 'list' }
}

export default function App() {
  const [sweaters, setSweaters] = useState<Sweater[]>(() => loadStore().sweaters)
  const [route, setRoute] = useState(routeFromHash)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [replacement, setReplacement] = useState('#1f4f73')
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onHash = () => {
      setRoute(routeFromHash())
      setMessage('')
    }
    window.addEventListener('hashchange', onHash)
    if (!window.location.hash) window.location.hash = '#/'
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    saveStore({ version: 1, sweaters })
  }, [sweaters])

  const current = route.page === 'sweater' ? sweaters.find((s) => s.id === route.id) : undefined

  const palette = useMemo(() => {
    if (!current) return []
    return paletteFromCells(current.grids.flatMap((g) => g.cells))
  }, [current])

  function persist(next: Sweater[]) {
    setSweaters(next)
  }

  function createSweater(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setMessage('Anna paidalle nimi.')
      return
    }
    const sweater: Sweater = {
      id: uid(),
      name: trimmed,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      grids: [],
    }
    persist([sweater, ...sweaters])
    setName('')
    setMessage('')
    window.location.hash = `#/paita/${sweater.id}`
  }

  function removeSweater(id: string) {
    persist(sweaters.filter((s) => s.id !== id))
    window.location.hash = '#/'
  }

  async function addFiles(fileList: FileList | null) {
    if (!current || !fileList?.length) return
    setBusy(true)
    setMessage('Luetaan kuvia…')
    const notes: string[] = []
    const added: Grid[] = []
    let imageIndex = current.grids.reduce((max, grid) => {
      const n = Number(grid.label.match(/Kuva (\d+)/)?.[1] ?? 0)
      return Math.max(max, n)
    }, 0)

    for (const file of Array.from(fileList)) {
      imageIndex += 1
      try {
        const image = await fileToImageData(file)
        const result = detectCharts(image)
        if (result.warnings.length) notes.push(`${file.name}: ${result.warnings[0]}`)
        result.grids.forEach((grid, i) => {
          added.push({
            id: uid(),
            label: result.grids.length > 1 ? `Kuva ${imageIndex} · ruudukko ${i + 1}` : `Kuva ${imageIndex}`,
            cols: grid.cols,
            rows: grid.rows,
            cells: grid.cells,
          })
        })
      } catch (error) {
        notes.push(error instanceof Error ? error.message : 'Kuvan käsittely epäonnistui.')
      }
    }

    if (added.length) {
      const map = unifyPalette([...current.grids.flatMap((g) => g.cells), ...added.flatMap((g) => g.cells)])
      const remap = (cells: string[]) => cells.map((cell) => map.get(cell.toLowerCase()) ?? cell)
      persist(
        sweaters.map((sweater) =>
          sweater.id === current.id
            ? touch({
                ...sweater,
                grids: [
                  ...sweater.grids.map((grid) => ({ ...grid, cells: remap(grid.cells) })),
                  ...added.map((grid) => ({ ...grid, cells: remap(grid.cells) })),
                ],
              })
            : sweater,
        ),
      )
      notes.unshift(`Lisättiin ${added.length} ruudukkoa. Alkuperäisiä kuvia ei tallenneta.`)
    }
    setMessage(notes.join(' '))
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
    if (cameraRef.current) cameraRef.current.value = ''
  }

  function recolor() {
    if (!current || !selected) return
    const from = selected.toLowerCase()
    const to = replacement.toLowerCase()
    persist(
      sweaters.map((sweater) =>
        sweater.id === current.id
          ? touch({
              ...sweater,
              grids: sweater.grids.map((grid) => ({
                ...grid,
                cells: grid.cells.map((cell) => (cell.toLowerCase() === from ? to : cell)),
              })),
            })
          : sweater,
      ),
    )
    setSelected(to)
    setMessage('Väri vaihdettiin kaikkiin tämän paidan ruudukoihin.')
  }

  function removeGrid(gridId: string) {
    if (!current) return
    persist(
      sweaters.map((sweater) =>
        sweater.id === current.id ? touch({ ...sweater, grids: sweater.grids.filter((g) => g.id !== gridId) }) : sweater,
      ),
    )
  }

  return (
    <div className="page">
      <header className="top">
        <a className="brand" href="#/">
          <span className="mark" aria-hidden="true" />
          <span>
            <strong>Islantilaispaita</strong>
            <em>Kaavioiden digitointi</em>
          </span>
        </a>
        <p className="note">Tiedot jäävät tähän selaimeen. Kuvia ei tallenneta.</p>
      </header>

      {route.page === 'list' || !current ? (
        <main className="stack">
          <section className="card hero">
            <h1>Tee kaavioista selkeä ruudukko</h1>
            <p>
              Nimeä paita, kuvaa tai lataa neulekaaviot ja saat jokaisesta ruudukosta oman digitaalisen version.
              Samat värit näkyvät yhteisenä palettina, ja värin voi vaihtaa kerralla.
            </p>
            <form className="create" onSubmit={createSweater}>
              <label>
                Paidalle nimi
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Esim. Sininen kaarrokepaita"
                  maxLength={60}
                />
              </label>
              <button type="submit">Luo paita</button>
            </form>
            {message && route.page === 'list' ? <p className="status">{message}</p> : null}
          </section>

          <section className="card">
            <h2>Omat paidat</h2>
            {sweaters.length === 0 ? (
              <p className="empty">Ei vielä paitoja. Luo ensimmäinen yllä.</p>
            ) : (
              <ul className="sweater-list">
                {sweaters.map((sweater) => (
                  <li key={sweater.id}>
                    <a href={`#/paita/${sweater.id}`}>
                      <strong>{sweater.name}</strong>
                      <span>
                        {sweater.grids.length} ruudukkoa · {paletteFromCells(sweater.grids.flatMap((g) => g.cells)).length}{' '}
                        väriä
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </main>
      ) : (
        <main className="stack">
          <section className="card detail-head">
            <div>
              <a className="back" href="#/">
                ← Kaikki paidat
              </a>
              <h1>{current.name}</h1>
              <p>Lisää yksi tai useampi kuva. Jokaisesta kuvasta etsitään erilliset kaavioruudukot.</p>
            </div>
            <button className="ghost" type="button" onClick={() => removeSweater(current.id)}>
              Poista paita
            </button>
          </section>

          <section className="card">
            <h2>Kuvat</h2>
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
                Lataa kuvia
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => cameraRef.current?.click()}>
                Ota kuva
              </button>
            </div>
            <input
              ref={fileRef}
              className="sr"
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              onChange={(e) => void addFiles(e.target.files)}
            />
            <input
              ref={cameraRef}
              className="sr"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void addFiles(e.target.files)}
            />
            <p className="hint">JPG ja PNG toimivat varmimmin. Jos HEIC ei aukea, muunna kuva JPG-muotoon.</p>
            {busy ? <p className="status">Käsitellään kuvaa…</p> : null}
            {message ? <p className="status">{message}</p> : null}
          </section>

          <section className="card">
            <h2>Yhteinen paletti</h2>
            {palette.length === 0 ? (
              <p className="empty">Paletti syntyy, kun ruudukot on luettu.</p>
            ) : (
              <>
                <div className="palette">
                  {palette.map((entry) => {
                    const rgb = hexToRgb(entry.hex)
                    const dark = luminance(rgb) < 140
                    return (
                      <button
                        key={entry.hex}
                        type="button"
                        className={selected === entry.hex ? 'swatch on' : 'swatch'}
                        style={{ background: entry.hex, color: dark ? '#f7fbfc' : '#1c3038' }}
                        onClick={() => {
                          setSelected(entry.hex)
                          setReplacement(entry.hex)
                        }}
                      >
                        <span>{entry.hex}</span>
                        <small>{entry.count} ruutua</small>
                      </button>
                    )
                  })}
                </div>
                <div className="recolor">
                  <label>
                    Uusi väri
                    <input
                      type="color"
                      value={replacement}
                      onChange={(e) => setReplacement(e.target.value)}
                      disabled={!selected}
                    />
                  </label>
                  <button type="button" disabled={!selected} onClick={recolor}>
                    Vaihda valittu väri
                  </button>
                </div>
              </>
            )}
          </section>

          <section className="grids">
            <h2>Ruudukot</h2>
            {current.grids.length === 0 ? (
              <p className="empty card">Ei vielä ruudukoita. Lataa kaaviokuva.</p>
            ) : (
              current.grids.map((grid) => (
                <article className="card grid-card" key={grid.id}>
                  <header>
                    <div>
                      <h3>{grid.label}</h3>
                      <p>
                        {grid.cols} × {grid.rows} ruutua
                      </p>
                    </div>
                    <button className="ghost" type="button" onClick={() => removeGrid(grid.id)}>
                      Poista
                    </button>
                  </header>
                  <GridView grid={grid} />
                </article>
              ))
            )}
          </section>
        </main>
      )}
    </div>
  )
}

function GridView({ grid }: { grid: Grid }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const cell = grid.cols > 24 ? 10 : grid.cols > 14 ? 14 : 18
    canvas.width = grid.cols * cell
    canvas.height = grid.rows * cell
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        ctx.fillStyle = grid.cells[r * grid.cols + c] ?? '#ddd'
        ctx.fillRect(c * cell, r * cell, cell, cell)
        ctx.strokeStyle = 'rgba(40, 58, 66, 0.35)'
        ctx.strokeRect(c * cell + 0.5, r * cell + 0.5, cell - 1, cell - 1)
      }
    }
  }, [grid])
  return <canvas ref={ref} className="grid-canvas" aria-label={`${grid.label}, ${grid.cols} kertaa ${grid.rows}`} />
}
