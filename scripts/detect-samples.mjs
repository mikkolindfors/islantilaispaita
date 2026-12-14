#!/usr/bin/env node
/**
 * Run chart detection on a folder of sample photos and print grid counts,
 * dimensions, and palette sizes. Requires Google Chrome and project deps.
 *
 *   node scripts/detect-samples.mjs /path/to/photos
 */
import { spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { basename, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const sampleDir = resolve(process.argv[2] || '')
if (!process.argv[2]) {
  console.error('Usage: node scripts/detect-samples.mjs <sample-dir>')
  process.exit(1)
}

const files = (await readdir(sampleDir))
  .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
  .sort()
if (!files.length) {
  console.error(`No images in ${sampleDir}`)
  process.exit(1)
}

const vitePort = await freePort()
const chromePort = await freePort()
const viteBin = resolve(root, 'node_modules/.bin/vite')
const vite = spawn(viteBin, ['--port', String(vitePort), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
})
const chromeBin = process.env.CHROME_BIN || '/opt/google/chrome/chrome'
const chrome = spawn(
  chromeBin,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--user-data-dir=/tmp/islantilaispaita-detect-${chromePort}`,
    `--remote-debugging-port=${chromePort}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
)

try {
  await waitFor(`http://127.0.0.1:${vitePort}/`, 20000)
  await waitFor(`http://127.0.0.1:${chromePort}/json/version`, 20000)
  const rows = []
  for (const file of files) {
    const bytes = await readFile(resolve(sampleDir, file))
    const mime = extname(file).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg'
    const result = await detectInChrome(vitePort, chromePort, bytes, mime)
    rows.push({ file: basename(file), ...result })
  }
  console.log('file\tgrids\tdimensions\tpalettes\tmarks')
  for (const row of rows) {
    const dims = row.grids.map((g) => `${g.cols}x${g.rows}`).join(',')
    const pals = row.grids.map((g) => String(g.palette)).join(',')
    const marks = row.grids.map((g) => String(g.marks)).join(',')
    console.log(`${row.file}\t${row.grids.length}\t${dims || '-'}\t${pals || '-'}\t${marks || '-'}`)
    if (row.warnings.length) console.log(`  warnings: ${row.warnings.join(' ')}`)
  }
  if (rows.some((row) => row.grids.length === 0)) process.exitCode = 2
} finally {
  chrome.kill('SIGTERM')
  vite.kill('SIGTERM')
}

async function detectInChrome(vitePort, chromePort, bytes, mime) {
  const version = await fetch(`http://127.0.0.1:${chromePort}/json/version`).then((r) => r.json())
  const ws = new WebSocket(version.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve)
    ws.addEventListener('error', reject)
  })
  let nextId = 1
  const pending = new Map()
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data))
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(JSON.stringify(msg.error)))
      else resolve(msg.result)
    }
  })
  const send = (method, params = {}, sessionId) => {
    const id = nextId++
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    ws.send(JSON.stringify(payload))
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
  }

  const created = await send('Target.createTarget', { url: `http://127.0.0.1:${vitePort}/` })
  const attached = await send('Target.attachToTarget', { targetId: created.targetId, flatten: true })
  const sessionId = attached.sessionId
  await send('Runtime.enable', {}, sessionId)
  const dataUrl = `data:${mime};base64,${bytes.toString('base64')}`
  const expression = `
    (async () => {
      const { detectCharts } = await import('/src/lib/detect.ts')
      const { paletteFromCells } = await import('/src/lib/color.ts')
      const blob = await (await fetch(${JSON.stringify(dataUrl)})).blob()
      const bitmap = await createImageBitmap(blob)
      const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height))
      const w = Math.max(1, Math.round(bitmap.width * scale))
      const h = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(bitmap, 0, 0, w, h)
      bitmap.close()
      const result = detectCharts(ctx.getImageData(0, 0, w, h))
      return {
        warnings: result.warnings,
        grids: result.grids.map((grid) => {
          const filled = grid.cells.filter((_, i) => !grid.empty[i] && !grid.outside[i])
          return {
            cols: grid.cols,
            rows: grid.rows,
            palette: paletteFromCells(filled).length,
            marks: grid.marks.filter(Boolean).length,
          }
        }),
      }
    })()
  `
  const evaluated = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)
  await send('Target.closeTarget', { targetId: created.targetId })
  ws.close()
  if (evaluated.exceptionDetails) {
    throw new Error(evaluated.exceptionDetails.text || 'detect failed')
  }
  return evaluated.result.value
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
    server.on('error', reject)
  })
}

async function waitFor(url, timeoutMs) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok || res.status === 404) return
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(`Timed out waiting for ${url}`)
}
