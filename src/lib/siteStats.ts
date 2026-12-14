const STATS_NAMESPACE = 'mikkolindfors-islantilaispaita'
const STATS_API = 'https://abacus.jasoncameron.dev'
export const VISITOR_KEY = 'ip-stats-visited'
export const THUMB_KEY = 'ip-stats-thumbed'

export type SiteStatsSnapshot = {
  thumbs: number
  visitors: number
  thumbed: boolean
}

type CounterName = 'thumbs' | 'thumb-removes' | 'visitors'

let thumbUps: number | null = null
let thumbRemoves: number | null = null
let visitorCount: number | null = null
let started: Promise<void> | null = null

function timeoutSignal(): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(10000)
  const controller = new AbortController()
  window.setTimeout(() => controller.abort(), 10000)
  return controller.signal
}

async function getCounter(name: CounterName): Promise<number> {
  const response = await fetch(`${STATS_API}/get/${STATS_NAMESPACE}/${name}`, {
    signal: timeoutSignal(),
  })
  if (response.status === 404) return 0
  if (!response.ok) throw new Error('statsFailed')
  const data = (await response.json()) as { value?: unknown }
  return Number(data.value) || 0
}

async function hitCounter(name: CounterName): Promise<number> {
  const response = await fetch(`${STATS_API}/hit/${STATS_NAMESPACE}/${name}`, {
    signal: timeoutSignal(),
  })
  if (!response.ok) throw new Error('statsFailed')
  const data = (await response.json()) as { value?: unknown }
  return Number(data.value) || 0
}

export function visibleThumbCount(): number {
  const ups = Number(thumbUps) || 0
  const removes = Number(thumbRemoves) || 0
  return Math.max(0, ups - removes)
}

export function formatStatCount(value: number | null): string {
  if (value == null || !Number.isFinite(Number(value))) return '–'
  return new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 0 }).format(Number(value))
}

function snapshot(): SiteStatsSnapshot | null {
  if (thumbUps == null || visitorCount == null) return null
  return {
    thumbs: visibleThumbCount(),
    visitors: visitorCount,
    thumbed: localStorage.getItem(THUMB_KEY) === '1',
  }
}

async function loadStats(): Promise<void> {
  const [ups, removes, visitors] = await Promise.all([
    getCounter('thumbs'),
    getCounter('thumb-removes'),
    getCounter('visitors'),
  ])
  thumbUps = ups
  thumbRemoves = removes
  visitorCount = visitors
  if (localStorage.getItem(VISITOR_KEY) !== '1') {
    visitorCount = await hitCounter('visitors')
    localStorage.setItem(VISITOR_KEY, '1')
  }
}

export function initSiteStats(): Promise<SiteStatsSnapshot | null> {
  if (!started) {
    started = loadStats().catch((error) => {
      started = null
      throw error
    })
  }
  return started.then(() => snapshot()).catch(() => null)
}

export async function toggleThumb(): Promise<SiteStatsSnapshot | null> {
  if (thumbUps == null || visitorCount == null) return snapshot()
  const thumbed = localStorage.getItem(THUMB_KEY) === '1'
  if (thumbed) {
    thumbRemoves = await hitCounter('thumb-removes')
    localStorage.removeItem(THUMB_KEY)
  } else {
    thumbUps = await hitCounter('thumbs')
    localStorage.setItem(THUMB_KEY, '1')
  }
  return snapshot()
}
