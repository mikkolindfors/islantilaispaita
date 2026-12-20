import { useEffect, useMemo, useRef, useState } from 'react'
import { fileToImageData, detectCharts } from './lib/detect'
import { hexToRgb, luminance, paletteFromCells, unifyPalette } from './lib/color'
import { drawGrid, gridMetrics, labelsOrFallback } from './lib/gridDraw'
import {
  insertCol,
  insertRow,
  knittingColLabels,
  knittingRowLabels,
  mergeColors,
  paintCell,
  removeCol,
  removeRow,
  vOnlyMark,
  type Paint,
  type Side,
} from './lib/gridEdit'
import { downloadSweaterPdf } from './lib/pdf'
import { PdfImportError, sweaterFromPdfBytes } from './lib/pdfPayload'
import {
  DEFAULT_STITCHES_BELLY,
  DEFAULT_STITCHES_CHEST,
  DEFAULT_STITCHES_CHEST_LOWER,
  DEFAULT_STITCHES_COLLAR,
  DEFAULT_STITCHES_HEM,
  DEFAULT_STITCHES_POHJA,
  DEFAULT_STITCHES_SLEEVE,
  MAX_PLACEMENT_STITCHES,
  MIN_PLACEMENT_STITCHES,
  assignedPlacements,
  loadStore,
  normalizeMainColor,
  normalizePlacementGrids,
  normalizeStitchesBelly,
  normalizeStitchesChest,
  normalizeStitchesChestLower,
  normalizeStitchesCollar,
  normalizeStitchesHem,
  normalizeStitchesPohja,
  normalizeStitchesSleeve,
  saveStore,
  touch,
  uid,
} from './lib/storage'
import { PREVIEW_HEIGHT, PREVIEW_WIDTH, drawSweaterPreview, yarnFromSweater } from './lib/sweaterPreview'
import { SiteStats } from './SiteStats'
import { SWEATER_PLACEMENTS, type Grid, type Sweater, type SweaterPlacement } from './types'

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
  const [mergeOn, setMergeOn] = useState(false)
  const [mergeSet, setMergeSet] = useState<string[]>([])
  const [mergeKeep, setMergeKeep] = useState<string | null>(null)
  const [paintOn, setPaintOn] = useState(false)
  const [paint, setPaint] = useState<Paint | null>(null)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [stitchDraft, setStitchDraft] = useState<Partial<Record<StitchField, string>>>({})
  const [importBusy, setImportBusy] = useState(false)
  const [newColor, setNewColor] = useState('#c45c26')
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const pdfImportRef = useRef<HTMLInputElement>(null)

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
    return paletteForSweater(current)
  }, [current])

  const mainColor = current ? yarnFromSweater(current) : '#c9bba8'
  const mainColorStored = Boolean(current && normalizeMainColor(current.mainColor))

  function persist(next: Sweater[] | ((prev: Sweater[]) => Sweater[])) {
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
      placementGrids: {},
      stitchesChest: DEFAULT_STITCHES_CHEST,
      stitchesChestLower: DEFAULT_STITCHES_CHEST_LOWER,
      stitchesBelly: DEFAULT_STITCHES_BELLY,
      stitchesHem: DEFAULT_STITCHES_HEM,
      stitchesSleeve: DEFAULT_STITCHES_SLEEVE,
      stitchesCollar: DEFAULT_STITCHES_COLLAR,
      stitchesPohja: DEFAULT_STITCHES_POHJA,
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

  async function importPdf(fileList: FileList | null) {
    const file = fileList?.[0]
    if (!file) return
    setImportBusy(true)
    setMessage('Luetaan PDF:ää…')
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const sweater = sweaterFromPdfBytes(bytes)
      persist((prev) => [sweater, ...prev])
      setMessage(`Tuotiin paita ${sweater.name}.`)
      window.location.hash = `#/paita/${sweater.id}`
    } catch (error) {
      const text = error instanceof PdfImportError || error instanceof Error ? error.message : ''
      setMessage(text || 'PDF:n tuonti epäonnistui.')
    }
    setImportBusy(false)
    if (pdfImportRef.current) pdfImportRef.current.value = ''
  }

  function addBlankPattern() {
    if (!current) return
    const n =
      current.grids.reduce((max, grid) => {
        const match = Number(grid.label.match(/Kuvio (\d+)/)?.[1] ?? 0)
        return Math.max(max, match)
      }, 0) + 1
    const size = 5
    const count = size * size
    const grid: Grid = {
      id: uid(),
      label: `Kuvio ${n}`,
      cols: size,
      rows: size,
      cells: new Array<string>(count).fill('#f7fbfc'),
      empty: new Array<boolean>(count).fill(true),
      outside: new Array<boolean>(count).fill(false),
      marks: new Array<string>(count).fill(''),
      rowLabels: knittingRowLabels(size),
      colLabels: knittingColLabels(size),
    }
    persist(
      sweaters.map((sweater) => {
        if (sweater.id !== current.id) return sweater
        const grids = [...sweater.grids, grid]
        const placementGrids = normalizePlacementGrids(sweater.placementGrids, grids, sweater.placements)
        if (!sweater.grids.length && !placementGrids.kaulus) placementGrids.kaulus = grid.id
        return touch({ ...sweater, grids, placementGrids })
      }),
    )
    setMessage('Lisättiin tyhjä 5×5 kuvio. Maalaa ruutuja tai muuta kokoa riveillä ja sarakkeilla.')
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
            empty: grid.empty,
            outside: grid.outside,
            marks: grid.marks.map((mark) => vOnlyMark(mark)),
            rowLabels: grid.rowLabels,
            colLabels: knittingColLabels(grid.cols),
          })
        })
      } catch (error) {
        notes.push(error instanceof Error ? error.message : 'Kuvan käsittely epäonnistui.')
      }
    }

    if (added.length) {
      const map = unifyPalette([...current.grids.flatMap((g) => filledCells(g)), ...added.flatMap((g) => filledCells(g))])
      const remap = (cells: string[]) => cells.map((cell) => map.get(cell.toLowerCase()) ?? cell)
      persist(
        sweaters.map((sweater) => {
          if (sweater.id !== current.id) return sweater
          const grids = [
            ...sweater.grids.map((grid) => ({ ...grid, cells: remap(grid.cells) })),
            ...added.map((grid) => ({ ...grid, cells: remap(grid.cells) })),
          ]
          const placementGrids = normalizePlacementGrids(sweater.placementGrids, grids, sweater.placements)
          if (!sweater.grids.length && added[0] && !placementGrids.kaulus) placementGrids.kaulus = added[0].id
          return touch({ ...sweater, grids, placementGrids })
        }),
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
              ...(normalizeMainColor(sweater.mainColor) === from ? { mainColor: to } : {}),
              extraColors: remapExtraColors(sweater.extraColors, (hex) => (hex === from ? to : hex)),
              grids: sweater.grids.map((grid) => ({
                ...grid,
                cells: grid.cells.map((cell, i) =>
                  grid.empty?.[i] || grid.outside?.[i] ? cell : cell.toLowerCase() === from ? to : cell,
                ),
              })),
            })
          : sweater,
      ),
    )
    setSelected(to)
    setMessage('Väri vaihdettiin kaikkiin tämän paidan ruudukoihin.')
  }

  function toggleMerge(hex: string) {
    setMergeSet((prev) => {
      const next = prev.includes(hex) ? prev.filter((item) => item !== hex) : [...prev, hex]
      setMergeKeep((keep) => (keep && next.includes(keep) ? keep : (next[0] ?? null)))
      return next
    })
  }

  function mergeSelected() {
    if (!current || mergeSet.length < 2 || !mergeKeep) return
    const keep = mergeKeep.toLowerCase()
    const mergeSetLower = mergeSet.map((hex) => hex.toLowerCase())
    persist(
      sweaters.map((sweater) =>
        sweater.id === current.id
          ? touch({
              ...sweater,
              grids: mergeColors(sweater.grids, mergeSet, keep),
              extraColors: remapExtraColors(sweater.extraColors, (hex) => (mergeSetLower.includes(hex) ? keep : hex)),
              ...(sweater.mainColor && mergeSetLower.includes(sweater.mainColor.toLowerCase())
                ? { mainColor: keep }
                : {}),
            })
          : sweater,
      ),
    )
    setMessage(`Yhdistettiin ${mergeSet.length} väriä väriin ${keep}.`)
    setSelected(keep)
    setReplacement(keep)
    setMergeSet([keep])
    setMergeKeep(keep)
    if (paint?.kind === 'color' && mergeSet.map((h) => h.toLowerCase()).includes(paint.hex.toLowerCase())) {
      setPaint({ kind: 'color', hex: keep })
    }
  }

  function paintGridCell(gridId: string, index: number) {
    if (!current || !paintOn || !paint) return
    const sweaterId = current.id
    persist((prev) =>
      prev.map((sweater) => {
        if (sweater.id !== sweaterId) return sweater
        const grid = sweater.grids.find((item) => item.id === gridId)
        if (!grid) return sweater
        const next = paintCell(grid, index, paint)
        if (next === grid) return sweater
        return touch({
          ...sweater,
          grids: sweater.grids.map((item) => (item.id === gridId ? next : item)),
        })
      }),
    )
  }

  function editGrid(gridId: string, next: Grid, note: string) {
    if (!current) return
    const sweaterId = current.id
    persist((prev) =>
      prev.map((sweater) =>
        sweater.id === sweaterId
          ? touch({
              ...sweater,
              grids: sweater.grids.map((item) => (item.id === gridId ? next : item)),
            })
          : sweater,
      ),
    )
    setMessage(note)
  }

  function removeGrid(gridId: string) {
    if (!current) return
    persist(
      sweaters.map((sweater) => {
        if (sweater.id !== current.id) return sweater
        const grids = sweater.grids.filter((g) => g.id !== gridId)
        return touch({
          ...sweater,
          grids,
          placementGrids: normalizePlacementGrids(sweater.placementGrids, grids, sweater.placements),
        })
      }),
    )
  }

  function setMainColor(hex: string) {
    if (!current) return
    const next = normalizeMainColor(hex)
    if (!next) return
    const sweaterId = current.id
    persist((prev) =>
      prev.map((sweater) => (sweater.id === sweaterId ? touch({ ...sweater, mainColor: next }) : sweater)),
    )
  }

  function setPlacementGrid(placement: SweaterPlacement, gridId: string) {
    if (!current) return
    const sweaterId = current.id
    persist((prev) =>
      prev.map((sweater) => {
        if (sweater.id !== sweaterId) return sweater
        const placementGrids = {
          ...normalizePlacementGrids(sweater.placementGrids, sweater.grids, sweater.placements),
        }
        if (!gridId) delete placementGrids[placement]
        else if (sweater.grids.some((grid) => grid.id === gridId)) placementGrids[placement] = gridId
        return touch({
          ...sweater,
          placementGrids,
          placements: assignedPlacements(placementGrids),
        })
      }),
    )
  }

  function setStitchField(field: StitchField, value: string) {
    if (!current) return
    const sweaterId = current.id
    const next =
      field === 'stitchesSleeve'
        ? normalizeStitchesSleeve(value)
        : field === 'stitchesCollar'
          ? normalizeStitchesCollar(value)
          : field === 'stitchesChest'
            ? normalizeStitchesChest(value)
            : field === 'stitchesChestLower'
              ? normalizeStitchesChestLower(value)
              : field === 'stitchesBelly'
                ? normalizeStitchesBelly(value)
                : field === 'stitchesHem'
                  ? normalizeStitchesHem(value)
                  : normalizeStitchesPohja(value)
    persist((prev) =>
      prev.map((sweater) => (sweater.id === sweaterId ? touch({ ...sweater, [field]: next }) : sweater)),
    )
  }

  function renameSweater(name: string) {
    if (!current) return
    const sweaterId = current.id
    persist((prev) =>
      prev.map((sweater) => (sweater.id === sweaterId ? touch({ ...sweater, name }) : sweater)),
    )
  }

  function renameGrid(gridId: string, label: string) {
    if (!current) return
    const sweaterId = current.id
    persist((prev) =>
      prev.map((sweater) =>
        sweater.id === sweaterId
          ? touch({
              ...sweater,
              grids: sweater.grids.map((grid) => (grid.id === gridId ? { ...grid, label } : grid)),
            })
          : sweater,
      ),
    )
  }

  function togglePreviewCollapsed() {
    if (!current) return
    const sweaterId = current.id
    persist((prev) =>
      prev.map((sweater) =>
        sweater.id === sweaterId ? touch({ ...sweater, previewCollapsed: !sweater.previewCollapsed }) : sweater,
      ),
    )
  }

  function toggleGridCollapsed(gridId: string) {
    if (!current) return
    persist(
      sweaters.map((sweater) =>
        sweater.id === current.id
          ? touch({
              ...sweater,
              grids: sweater.grids.map((grid) => (grid.id === gridId ? { ...grid, collapsed: !grid.collapsed } : grid)),
            })
          : sweater,
      ),
    )
  }

  async function downloadPdf() {
    if (!current?.grids.length || pdfBusy) return
    setPdfBusy(true)
    setMessage('Luodaan PDF:ää…')
    try {
      await downloadSweaterPdf(current)
      setMessage(`PDF ladattu: paidan kuva, ${current.grids.length} ruudukkoa ja paidan tiedot tuontia varten.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'PDF:n luonti epäonnistui.')
    }
    setPdfBusy(false)
  }

  return (
    <div className="page">
      <header className="top">
        <a className="brand" href="#/">
          <span className="mark" aria-hidden="true" />
          <span>
            <strong>Norjalaispaita</strong>
            <em>Kaavioiden digitointi</em>
          </span>
        </a>
        <div className="top-meta">
          <SiteStats />
          <p className="note">Tiedot tallentuvat tähän selaimeen. Alkuperäisiä kuvia ei tallenneta.</p>
        </div>
      </header>

      {route.page === 'list' || !current ? (
        <main className="stack">
          <section className="card hero">
            <p className="lead">
              Tässä työkalussa muunnat norjalaispaidan neulekaaviot digitoiduiksi ruudukoiksi. Luo paita, lataa
              kaaviokuvat tai aloita tyhjä kuvio. Sovellus jakaa kuvat ruudukoiksi, kerää värit yhteiseen palettiin
              ja näyttää paidan kuvan valituista kuvioista. Voit vaihtaa värejä, maalata ruutuja ja tallentaa työn
              tähän selaimeen.
            </p>
            <h2>Luo uusi paita</h2>
            <form className="create" onSubmit={createSweater}>
              <label>
                Paidan nimi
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
            <h2>Tuo PDF</h2>
            <p className="hint">
              Valitse aiemmin tästä sovelluksesta ladattu PDF. Paita tallentuu tähän selaimeen uutena paitana:
              ruudukot, värit, paikat, pääväri ja ruutumäärät tulevat mukaan.
            </p>
            <div className="actions">
              <button type="button" disabled={importBusy} onClick={() => pdfImportRef.current?.click()}>
                {importBusy ? 'Tuodaan PDF:ää…' : 'Valitse PDF'}
              </button>
            </div>
            <input
              ref={pdfImportRef}
              className="sr"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => void importPdf(e.target.files)}
            />
          </section>

          <section className="card">
            <h2>Omat paidat</h2>
            {sweaters.length === 0 ? (
              <p className="empty">Ei vielä paitoja. Luo ensimmäinen yllä tai tuo PDF.</p>
            ) : (
              <ul className="sweater-grid">
                {sweaters.map((sweater) => (
                  <li key={sweater.id}>
                    <a className="sweater-tile" href={`#/paita/${sweater.id}`}>
                      <SweaterPreview sweater={sweater} compact />
                      <strong>{sweater.name}</strong>
                      <span>{sweater.grids.length} {sweater.grids.length === 1 ? 'ruudukko' : 'ruudukkoa'}</span>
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
            <div className="detail-title">
              <a className="back" href="#/">
                ← Kaikki paidat
              </a>
              <label className="sweater-name">
                Paidalle nimi
                <input
                  value={current.name}
                  maxLength={60}
                  onChange={(e) => renameSweater(e.target.value)}
                  onBlur={(e) => {
                    const next = e.target.value.trim() || 'Paita'
                    if (next !== current.name) renameSweater(next)
                  }}
                />
              </label>
              <p>Lataa kaaviokuvia tai luo tyhjä kuvio. Sovellus etsii kuvasta erilliset ruudukot. Paidan nimen voi vaihtaa milloin tahansa.</p>
            </div>
            <div className="detail-actions">
              <button type="button" disabled={!current.grids.length || pdfBusy || busy} onClick={() => void downloadPdf()}>
                {pdfBusy ? 'Luodaan PDF:ää…' : 'Lataa PDF'}
              </button>
              <button className="ghost" type="button" onClick={() => removeSweater(current.id)}>
                Poista paita
              </button>
            </div>
          </section>
          {message && !busy ? <p className="status page-status">{message}</p> : null}

          <section className="card">
            <h2>Kuvat</h2>
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
                Lataa kuvia
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => cameraRef.current?.click()}>
                Ota kuva
              </button>
              <button type="button" className="ghost" disabled={busy} onClick={addBlankPattern}>
                Uusi kuvio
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
            <p className="hint">JPG ja PNG toimivat varmimmin. HEIC ei aukea kaikissa selaimissa, joten muunna se tarvittaessa JPG-muotoon.</p>
            {busy ? <p className="status">Käsitellään kuvaa…</p> : null}
          </section>

          <section className="card">
            <h2>Yhteinen paletti</h2>
            <p className="hint palette-intro">
              Paletti kokoaa tämän paidan värit yhteen paikkaan. Valitse väri, vaihda se kaikissa ruudukoissa tai
              lisää uusi väri maalausta varten. Yhdistä samankaltaiset värit tai maalaa ruutuja paletin vierestä.
            </p>
            <div className="add-color">
              <p className="control-label">Uusi palettiväri</p>
              <div className="color-actions">
                <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} aria-label="Uusi palettiväri" />
                <button
                  type="button"
                  onClick={() => {
                    if (!current) return
                    const hex = newColor.toLowerCase()
                    const already = palette.some((entry) => entry.hex === hex)
                    persist(
                      sweaters.map((sweater) =>
                        sweater.id === current.id
                          ? touch({
                              ...sweater,
                              extraColors: already
                                ? sweater.extraColors
                                : [...(sweater.extraColors ?? []).filter((item) => item !== hex), hex],
                            })
                          : sweater,
                      ),
                    )
                    setSelected(hex)
                    setReplacement(hex)
                    setPaint({ kind: 'color', hex })
                    if (!paintOn) setPaintOn(true)
                    setMergeOn(false)
                    setMessage(already ? `Väri ${hex} on jo paletissa. Voit maalata sillä.` : `Lisättiin väri ${hex} palettiin.`)
                  }}
                >
                  Lisää palettiin
                </button>
              </div>
            </div>
            {palette.length === 0 && !current.grids.length ? (
              <p className="empty">Paletti syntyy, kun ruudukossa on värejä tai lisäät värin yllä. Tyhjään kuvioon voit maalata, tyhjentää ruutuja ja lisätä V-merkkejä, kun kuvio on luotu.</p>
            ) : (
              <div className="palette-row">
                {palette.length === 0 ? (
                  <p className="empty">Paletti syntyy, kun ruudukossa on värejä tai lisäät värin yllä. Voit silti maalata, tyhjentää ruutuja ja lisätä V-merkkejä.</p>
                ) : (
                  <div className="palette">
                    {palette.map((entry) => {
                      const rgb = hexToRgb(entry.hex)
                      const dark = luminance(rgb) < 140
                      const on = mergeOn ? mergeSet.includes(entry.hex) : selected === entry.hex
                      const painting = paintOn && paint?.kind === 'color' && paint.hex === entry.hex
                      return (
                        <button
                          key={entry.hex}
                          type="button"
                          className={`${on || painting ? 'swatch on' : 'swatch'}${mergeOn && mergeSet.includes(entry.hex) ? ' picked' : ''}`}
                          style={{ background: entry.hex, color: dark ? '#f7fbfc' : '#1c3038' }}
                          onClick={() => {
                            if (mergeOn) {
                              toggleMerge(entry.hex)
                              return
                            }
                            setSelected(entry.hex)
                            setReplacement(entry.hex)
                            if (paintOn) setPaint({ kind: 'color', hex: entry.hex })
                          }}
                        >
                          <span>{entry.hex}</span>
                          <small>{entry.count} ruutua</small>
                        </button>
                      )
                    })}
                  </div>
                )}
                {current.grids.length ? (
                  <PaletteEditTools
                    mergeOn={mergeOn}
                    paintOn={paintOn}
                    paint={paint}
                    replacement={replacement}
                    paletteCount={palette.length}
                    mergeSet={mergeSet}
                    mergeKeep={mergeKeep}
                    onToggleMerge={() => {
                      setMergeOn((on) => {
                        const next = !on
                        if (next) setPaintOn(false)
                        return next
                      })
                      setMergeSet(selected ? [selected] : [])
                      setMergeKeep(selected)
                    }}
                    onTogglePaint={() => {
                      setPaintOn((on) => {
                        const next = !on
                        if (next) setMergeOn(false)
                        return next
                      })
                      if (!paintOn) {
                        if (selected) setPaint({ kind: 'color', hex: selected })
                        else setPaint({ kind: 'color', hex: replacement.toLowerCase() })
                      }
                    }}
                    onMergeKeep={setMergeKeep}
                    onMerge={mergeSelected}
                    onPaintColor={(hex) => {
                      setReplacement(hex)
                      setSelected(hex)
                      setPaint({ kind: 'color', hex })
                    }}
                    onPaintEmpty={() => setPaint({ kind: 'empty' })}
                    onPaintMark={() => setPaint({ kind: 'mark', mark: 'V' })}
                    onPaintUnmark={() => setPaint({ kind: 'unmark' })}
                  />
                ) : null}
              </div>
            )}
            {palette.length ? (
              <div className="recolor">
                <p className="recolor-selected">
                  {selected ? (
                    <>
                      Valittu väri <span className="hex-chip">{selected}</span>
                    </>
                  ) : (
                    'Valitse ensin paletista vaihdettava väri.'
                  )}
                </p>
                <div className="recolor-controls">
                  <p className="control-label">Korvaava väri</p>
                  <div className="color-actions">
                    <input
                      type="color"
                      value={replacement}
                      onChange={(e) => setReplacement(e.target.value)}
                      disabled={!selected || mergeOn}
                      aria-label="Korvaava väri"
                    />
                    <button type="button" disabled={!selected || mergeOn} onClick={recolor}>
                      Vaihda valittu väri
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            <div className="main-color">
              <h3>Pääväri</h3>
              <p className="hint">
                Pääväri täyttää kuviottomat paidan osat ja kuvion tyhjät ruudut. Valitse väri paletin napeista tai
                värivalitsimesta.
                {mainColorStored
                  ? ''
                  : palette.length
                    ? ' Jos väriä ei ole valittu, käytetään paletin vaaleinta väriä.'
                    : ' Jos palettia ei vielä ole, käytetään neutraalia lankaväriä.'}
              </p>
              <div className="main-color-row">
                {palette.length ? (
                  <div className="main-swatches" role="group" aria-label="Valitse pääväri paletista">
                    {palette.map((entry) => {
                      const on = mainColor === entry.hex.toLowerCase()
                      return (
                        <button
                          key={`main-${entry.hex}`}
                          type="button"
                          className={on ? 'main-swatch on' : 'main-swatch'}
                          style={{ background: entry.hex }}
                          aria-pressed={on}
                          aria-label={`Pääväri ${entry.hex}`}
                          title={entry.hex}
                          onClick={() => setMainColor(entry.hex)}
                        />
                      )
                    })}
                  </div>
                ) : null}
                <div className="main-color-controls">
                  <label className="main-picker">
                    Valitse väri
                    <input
                      type="color"
                      value={mainColor}
                      onChange={(e) => setMainColor(e.target.value)}
                      aria-label="Paidan pääväri"
                    />
                  </label>
                  <div className="main-color-meta">
                    <span className="main-hex">{mainColor}</span>
                    {mainColorStored ? (
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => {
                          if (!current) return
                          const sweaterId = current.id
                          persist((prev) =>
                            prev.map((sweater) =>
                              sweater.id === sweaterId ? touch({ ...sweater, mainColor: undefined }) : sweater,
                            ),
                          )
                        }}
                      >
                        Palauta oletus
                      </button>
                    ) : (
                      <span className="main-default">Käytössä oletusväri</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className={current.previewCollapsed ? 'card preview-card collapsed' : 'card preview-card'}>
            <div className="preview-head">
              <div>
                <h2>Paidan kuva</h2>
                {current.previewCollapsed ? null : (
                  <p className="hint">
                    Valitse kullekin kohdalle yksi kuvio ja sen ruutumäärä. Ei kuviota jättää kohdan päävärin väriseksi.
                    Jos Pohjaan valitaan kuvio, se korvaa pohjavärin ja täyttää paidasta kaiken, mikä muuten olisi pohjaväriä. Muut kohdat piirtyvät sen päälle. Jos Pohjassa ei ole kuviota, käytetään pohjaväriä.
                    Saman kuvion voi käyttää useassa kohdassa. Ruutumäärä 20–300 kertoo, kuinka tiheästi kuvio kiertää.
                    Kuva päivittyy, kun värit, kuviot, pääväri, ruutumäärät tai paikat muuttuvat. Kuvio piirtyy samoin päin kuin kaavio.
                  </p>
                )}
              </div>
              <button
                className="ghost"
                type="button"
                aria-expanded={!current.previewCollapsed}
                onClick={togglePreviewCollapsed}
              >
                {current.previewCollapsed ? 'Laajenna' : 'Pienennä'}
              </button>
            </div>
            {current.previewCollapsed ? (
              <p className="hint collapsed-note">Paidan kuva on pienennetty. Paina Laajenna, niin paikkavalinnat ja esikatselu näkyvät taas.</p>
            ) : (
              <>
                <div className="placements">
                  {SWEATER_PLACEMENTS.map((placement) => {
                    const assigned = normalizePlacementGrids(current.placementGrids, current.grids, current.placements)[placement] ?? ''
                    const stitch = placementStitch(placement, current)
                    return (
                      <fieldset key={placement} className="placement-choice">
                        <legend>{placementLabel(placement)}</legend>
                        <label className="placement-stitches">
                          Ruutujen määrä
                          <input
                            type="number"
                            min={stitch.min}
                            max={stitch.max}
                            step={1}
                            aria-label={stitch.label}
                            value={stitchDraft[stitch.field] ?? String(stitch.value)}
                            onChange={(e) => {
                              const raw = e.target.value
                              setStitchDraft((prev) => ({ ...prev, [stitch.field]: raw }))
                              const n = Number(raw)
                              if (raw !== '' && Number.isFinite(n) && n >= stitch.min && n <= stitch.max) {
                                setStitchField(stitch.field, raw)
                              }
                            }}
                            onBlur={() => {
                              const raw = stitchDraft[stitch.field]
                              if (raw != null) setStitchField(stitch.field, raw === '' ? String(stitch.value) : raw)
                              setStitchDraft((prev) => {
                                const next = { ...prev }
                                delete next[stitch.field]
                                return next
                              })
                            }}
                          />
                        </label>
                        <label className="placement-pattern">
                          Kuvio
                          <select
                            value={assigned}
                            aria-label={`${placementLabel(placement)}: kuvio`}
                            onChange={(e) => setPlacementGrid(placement, e.target.value)}
                          >
                            <option value="">Ei kuviota</option>
                            {current.grids.map((grid) => (
                              <option key={grid.id} value={grid.id}>
                                {grid.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </fieldset>
                    )
                  })}
                </div>
                {current.grids.length === 0 ? (
                  <p className="empty">Lataa kaavio tai luo uusi kuvio, niin paidan kuva piirtyy kuvioiden väreillä.</p>
                ) : (
                  <SweaterPreview sweater={current} />
                )}
              </>
            )}
          </section>

          <section className="grids">
            <div className="grids-head">
              <div>
                <h2>Ruudukot</h2>
                <p className="hint">Nimeä kuviot, pienennä ne tarvittaessa ja muokkaa rivejä sekä sarakkeita. PDF ladataan sivun ylälaidasta. Ensimmäisellä sivulla on paidan kuva, ja jokainen ruudukko on omalla sivullaan.</p>
              </div>
            </div>
            {current.grids.length === 0 ? (
              <p className="empty card">Ei vielä ruudukoita. Lataa kaaviokuva tai luo tyhjä kuvio Kuvat-osiosta.</p>
            ) : (
              current.grids.map((grid) => (
                <article className={grid.collapsed ? 'card grid-card collapsed' : 'card grid-card'} key={grid.id}>
                  <header>
                    <div>
                      <label className="grid-name">
                        Kuvion nimi
                        <input
                          value={grid.label}
                          maxLength={60}
                          onChange={(e) => renameGrid(grid.id, e.target.value)}
                          onBlur={(e) => {
                            const next = e.target.value.trim() || 'Kuvio'
                            if (next !== grid.label) renameGrid(grid.id, next)
                          }}
                        />
                      </label>
                      <p>
                        {grid.cols} × {grid.rows} ruutua
                        {markCount(grid) ? ` · ${markCount(grid)} V-merkkiä` : ''}
                        {grid.collapsed ? ' · pienennetty' : ''}
                      </p>
                    </div>
                    <div className="grid-actions">
                      <button
                        className="ghost"
                        type="button"
                        aria-expanded={!grid.collapsed}
                        onClick={() => toggleGridCollapsed(grid.id)}
                      >
                        {grid.collapsed ? 'Laajenna' : 'Pienennä'}
                      </button>
                      <button className="ghost" type="button" onClick={() => removeGrid(grid.id)}>
                        Poista
                      </button>
                    </div>
                  </header>
                  {grid.collapsed ? (
                    <p className="hint collapsed-note">Ruudukko on pienennetty. Paina Laajenna, niin kaavio ja rivimuokkaus näkyvät taas.</p>
                  ) : (
                    <>
                      <GridView grid={grid} paintOn={paintOn && Boolean(paint)} onPaint={(index) => paintGridCell(grid.id, index)} />
                      <GridShapeEditor
                        grid={grid}
                        onChange={(next, note) => editGrid(grid.id, next, note)}
                      />
                    </>
                  )}
                </article>
              ))
            )}
          </section>
        </main>
      )}
    </div>
  )
}

function PaletteEditTools({
  mergeOn,
  paintOn,
  paint,
  replacement,
  paletteCount,
  mergeSet,
  mergeKeep,
  onToggleMerge,
  onTogglePaint,
  onMergeKeep,
  onMerge,
  onPaintColor,
  onPaintEmpty,
  onPaintMark,
  onPaintUnmark,
}: {
  mergeOn: boolean
  paintOn: boolean
  paint: Paint | null
  replacement: string
  paletteCount: number
  mergeSet: string[]
  mergeKeep: string | null
  onToggleMerge: () => void
  onTogglePaint: () => void
  onMergeKeep: (hex: string) => void
  onMerge: () => void
  onPaintColor: (hex: string) => void
  onPaintEmpty: () => void
  onPaintMark: () => void
  onPaintUnmark: () => void
}) {
  return (
    <div className="palette-tools">
      <div className="tools">
        <button
          type="button"
          className={mergeOn ? 'secondary' : 'ghost'}
          disabled={paletteCount < 2}
          onClick={onToggleMerge}
        >
          {mergeOn ? 'Lopeta yhdistäminen' : 'Yhdistä värejä'}
        </button>
        <button type="button" className={paintOn ? 'secondary' : 'ghost'} onClick={onTogglePaint}>
          {paintOn ? 'Lopeta maalaus' : 'Maalaa ruutuja'}
        </button>
      </div>
      {mergeOn ? (
        <div className="merge-box">
          <p className="hint">Valitse paletista vähintään kaksi väriä. Kaikki valitut ruudut vaihtuvat säilytettävään väriin tämän paidan jokaisessa ruudukossa.</p>
          <label>
            Säilytä tämä väri
            <select
              value={mergeKeep ?? ''}
              onChange={(e) => onMergeKeep(e.target.value)}
              disabled={mergeSet.length === 0}
            >
              {mergeSet.map((hex) => (
                <option key={hex} value={hex}>
                  {hex}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={mergeSet.length < 2 || !mergeKeep} onClick={onMerge}>
            Yhdistä yhdeksi väriksi
          </button>
        </div>
      ) : null}
      {paintOn ? (
        <div className="paint-box">
          <p className="hint">Valitse paletista tai maalausväristä väri, tyhjennä ruutu tai merkitse V. Napauta ruutua tai vedä ruudukossa.</p>
          <label className="paint-color">
            Maalausväri
            <input
              type="color"
              value={paint?.kind === 'color' ? paint.hex : replacement}
              onChange={(e) => onPaintColor(e.target.value.toLowerCase())}
            />
          </label>
          <button
            type="button"
            className={paint?.kind === 'empty' ? 'secondary' : 'ghost'}
            onClick={onPaintEmpty}
          >
            Tyhjennä ruutu
          </button>
          <button
            type="button"
            className={paint?.kind === 'mark' ? 'secondary' : 'ghost'}
            onClick={onPaintMark}
          >
            Lisää V
          </button>
          <button
            type="button"
            className={paint?.kind === 'unmark' ? 'secondary' : 'ghost'}
            onClick={onPaintUnmark}
          >
            Poista V
          </button>
        </div>
      ) : null}
    </div>
  )
}

function filledCells(grid: Grid): string[] {
  return grid.cells.filter((_, i) => !grid.empty?.[i] && !grid.outside?.[i])
}

function paletteForSweater(sweater: Sweater): { hex: string; count: number }[] {
  const fromCells = paletteFromCells(sweater.grids.flatMap((g) => filledCells(g)))
  const seen = new Set(fromCells.map((entry) => entry.hex))
  const extras = (sweater.extraColors ?? [])
    .map((hex) => hex.toLowerCase())
    .filter((hex) => {
      if (seen.has(hex)) return false
      seen.add(hex)
      return true
    })
    .map((hex) => ({ hex, count: 0 }))
  return [...fromCells, ...extras]
}

function remapExtraColors(colors: string[] | undefined, mapHex: (hex: string) => string): string[] {
  const next: string[] = []
  for (const color of colors ?? []) {
    const hex = mapHex(color.toLowerCase())
    if (hex && !next.includes(hex)) next.push(hex)
  }
  return next
}

function markCount(grid: Grid): number {
  return grid.marks?.filter((mark) => vOnlyMark(mark) === 'V').length ?? 0
}

function placementLabel(placement: SweaterPlacement): string {
  if (placement === 'hihan suu') return 'Hihan suu'
  return placement.charAt(0).toUpperCase() + placement.slice(1)
}

type StitchField =
  | 'stitchesChest'
  | 'stitchesChestLower'
  | 'stitchesBelly'
  | 'stitchesHem'
  | 'stitchesSleeve'
  | 'stitchesCollar'
  | 'stitchesPohja'

function placementStitch(
  placement: SweaterPlacement,
  sweater: Sweater,
): { field: StitchField; label: string; min: number; max: number; value: number } {
  if (placement === 'pohja') {
    return {
      field: 'stitchesPohja',
      label: 'Ruutujen määrä pohjassa',
      min: MIN_PLACEMENT_STITCHES,
      max: MAX_PLACEMENT_STITCHES,
      value: normalizeStitchesPohja(sweater.stitchesPohja ?? sweater.stitchesAround),
    }
  }
  if (placement === 'kaulus') {
    return {
      field: 'stitchesCollar',
      label: 'Ruutujen määrä kauluksessa',
      min: MIN_PLACEMENT_STITCHES,
      max: MAX_PLACEMENT_STITCHES,
      value: normalizeStitchesCollar(sweater.stitchesCollar),
    }
  }
  if (placement === 'rinta ylä') {
    return {
      field: 'stitchesChest',
      label: 'Ruutujen määrä rinnassa ylhäällä',
      min: MIN_PLACEMENT_STITCHES,
      max: MAX_PLACEMENT_STITCHES,
      value: normalizeStitchesChest(sweater.stitchesChest ?? sweater.stitchesAround),
    }
  }
  if (placement === 'rinta ala') {
    return {
      field: 'stitchesChestLower',
      label: 'Ruutujen määrä rinnassa alhaalla',
      min: MIN_PLACEMENT_STITCHES,
      max: MAX_PLACEMENT_STITCHES,
      value: normalizeStitchesChestLower(
        sweater.stitchesChestLower ?? sweater.stitchesChest ?? sweater.stitchesAround,
      ),
    }
  }
  if (placement === 'maha') {
    return {
      field: 'stitchesBelly',
      label: 'Ruutujen määrä mahassa',
      min: MIN_PLACEMENT_STITCHES,
      max: MAX_PLACEMENT_STITCHES,
      value: normalizeStitchesBelly(sweater.stitchesBelly ?? sweater.stitchesAround),
    }
  }
  if (placement === 'helma') {
    return {
      field: 'stitchesHem',
      label: 'Ruutujen määrä helmassa',
      min: MIN_PLACEMENT_STITCHES,
      max: MAX_PLACEMENT_STITCHES,
      value: normalizeStitchesHem(sweater.stitchesHem ?? sweater.stitchesAround),
    }
  }
  return {
    field: 'stitchesSleeve',
    label: 'Ruutujen määrä hihan suussa',
    min: MIN_PLACEMENT_STITCHES,
    max: MAX_PLACEMENT_STITCHES,
    value: normalizeStitchesSleeve(sweater.stitchesSleeve),
  }
}

function SweaterPreview({
  sweater,
  compact = false,
}: {
  sweater: Sweater
  compact?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    drawSweaterPreview(canvas, sweater)
    const parent = canvas.parentElement
    const maxW = parent?.clientWidth || canvas.width
    const maxH = compact ? 220 : 520
    const scale = Math.min(1, maxW / PREVIEW_WIDTH, maxH / PREVIEW_HEIGHT)
    canvas.style.width = `${Math.round(PREVIEW_WIDTH * scale)}px`
    canvas.style.height = `${Math.round(PREVIEW_HEIGHT * scale)}px`
  }, [sweater, compact])

  const className = compact ? 'sweater-preview compact' : 'sweater-preview'
  return (
    <div className={compact ? 'preview-fit compact' : 'preview-fit'}>
      <canvas
        ref={ref}
        className={className}
        aria-label={`${sweater.name}, paidan esikatselu`}
        width={PREVIEW_WIDTH}
        height={PREVIEW_HEIGHT}
      />
    </div>
  )
}

function GridShapeEditor({ grid, onChange }: { grid: Grid; onChange: (next: Grid, note: string) => void }) {
  const [row, setRow] = useState(0)
  const [col, setCol] = useState(0)
  const [rowSide, setRowSide] = useState<Side>('before')
  const [colSide, setColSide] = useState<Side>('before')
  const rowIndex = Math.min(row, Math.max(0, grid.rows - 1))
  const colIndex = Math.min(col, Math.max(0, grid.cols - 1))
  const rowLabels = labelsOrFallback(grid.rowLabels, grid.rows)
  const colLabels = knittingColLabels(grid.cols)

  return (
    <div className="shape">
      <h4>Rivit ja sarakkeet</h4>
      <p className="hint">
        Uusi rivi tai sarake kopioi valitun rivin tai sarakkeen. Valitse, kummalle puolelle kopio tulee, tai poista valittu rivi tai sarake. Muokkauksen jälkeen rivit numeroidaan alhaalta 1:stä ylöspäin ja sarakkeet oikealta 1:stä vasemmalle.
      </p>
      <div className="shape-row">
        <label>
          Lähderivi
          <select value={rowIndex} onChange={(e) => setRow(Number(e.target.value))}>
            {rowLabels.map((label, i) => (
              <option key={`${label}-${i}`} value={i}>
                Rivi {label || i + 1}
              </option>
            ))}
          </select>
        </label>
        <label>
          Puoli
          <select value={rowSide} onChange={(e) => setRowSide(e.target.value as Side)}>
            <option value="before">Yläpuolelle</option>
            <option value="after">Alapuolelle</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            const next = insertRow(grid, rowIndex, rowSide)
            const inserted = rowSide === 'before' ? rowIndex : rowIndex + 1
            setRow(inserted)
            onChange(next, `Lisättiin rivi kopioimalla rivi ${rowLabels[rowIndex] || rowIndex + 1}.`)
          }}
        >
          Lisää rivi
        </button>
        <button
          type="button"
          className="ghost"
          disabled={grid.rows <= 1}
          onClick={() => {
            const next = removeRow(grid, rowIndex)
            setRow(Math.max(0, rowIndex - 1))
            onChange(next, `Poistettiin rivi ${rowLabels[rowIndex] || rowIndex + 1}.`)
          }}
        >
          Poista rivi
        </button>
      </div>
      <div className="shape-row">
        <label>
          Lähdesarake
          <select value={colIndex} onChange={(e) => setCol(Number(e.target.value))}>
            {colLabels.map((label, i) => (
              <option key={`${label}-${i}`} value={i}>
                Sarake {label || i + 1}
              </option>
            ))}
          </select>
        </label>
        <label>
          Puoli
          <select value={colSide} onChange={(e) => setColSide(e.target.value as Side)}>
            <option value="before">Vasemmalle</option>
            <option value="after">Oikealle</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            const next = insertCol(grid, colIndex, colSide)
            const inserted = colSide === 'before' ? colIndex : colIndex + 1
            setCol(inserted)
            onChange(next, `Lisättiin sarake kopioimalla sarake ${colLabels[colIndex] || colIndex + 1}.`)
          }}
        >
          Lisää sarake
        </button>
        <button
          type="button"
          className="ghost"
          disabled={grid.cols <= 1}
          onClick={() => {
            const next = removeCol(grid, colIndex)
            setCol(Math.max(0, colIndex - 1))
            onChange(next, `Poistettiin sarake ${colLabels[colIndex] || colIndex + 1}.`)
          }}
        >
          Poista sarake
        </button>
      </div>
    </div>
  )
}

function GridView({
  grid,
  paintOn,
  onPaint,
}: {
  grid: Grid
  paintOn: boolean
  onPaint: (index: number) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const painting = useRef(false)
  const lastIndex = useRef(-1)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const { cell, padL, padB, padT, padR } = gridMetrics(grid)
    canvas.width = padL + grid.cols * cell + padR
    canvas.height = padT + grid.rows * cell + padB
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawGrid(ctx, grid)
    const parent = canvas.parentElement
    const maxW = parent?.clientWidth || canvas.width
    const maxH = Math.max(160, window.innerHeight - 220)
    const scale = Math.min(1, maxW / canvas.width, maxH / canvas.height)
    canvas.style.width = `${Math.round(canvas.width * scale)}px`
    canvas.style.height = `${Math.round(canvas.height * scale)}px`
  }, [grid])

  function cellAt(event: React.PointerEvent<HTMLCanvasElement>): number | null {
    const canvas = ref.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height
    const { cell, padL, padT } = gridMetrics(grid)
    const c = Math.floor((x - padL) / cell)
    const r = Math.floor((y - padT) / cell)
    if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return null
    return r * grid.cols + c
  }

  function paintAt(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!paintOn) return
    const index = cellAt(event)
    if (index == null || index === lastIndex.current) return
    lastIndex.current = index
    onPaint(index)
  }

  return (
    <div className="grid-fit">
      <canvas
        ref={ref}
        className={paintOn ? 'grid-canvas painting' : 'grid-canvas'}
        aria-label={`${grid.label}, ${grid.cols} kertaa ${grid.rows}`}
        onPointerDown={(event) => {
          if (!paintOn) return
          painting.current = true
          lastIndex.current = -1
          event.currentTarget.setPointerCapture(event.pointerId)
          paintAt(event)
        }}
        onPointerMove={(event) => {
          if (!painting.current) return
          paintAt(event)
        }}
        onPointerUp={() => {
          painting.current = false
          lastIndex.current = -1
        }}
        onPointerCancel={() => {
          painting.current = false
          lastIndex.current = -1
        }}
      />
    </div>
  )
}

