import { useEffect, useState } from 'react'
import { formatStatCount, initSiteStats, toggleThumb, type SiteStatsSnapshot } from './lib/siteStats'

const THUMB_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M9 21h9a2 2 0 0 0 1.93-1.47l2.12-7.5A1.5 1.5 0 0 0 20.6 10H14V5a3 3 0 0 0-3-3l-4 9v10Zm-6 0h4V10H3Z"
    />
  </svg>
)

const VISITOR_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M16 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm0 2c-2.67 0-8 1.34-8 4v2h10v-2c0-1.35.7-2.53 1.76-3.45C10.67 13.2 9.2 13 8 13Zm8 0c-.29 0-.62.02-.97.05A5.2 5.2 0 0 1 17 18v2h7v-2c0-2.66-5.33-4-8-4Z"
    />
  </svg>
)

export function SiteStats() {
  const [stats, setStats] = useState<SiteStatsSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    void initSiteStats().then((next) => {
      if (cancelled) return
      if (!next) {
        setFailed(true)
        return
      }
      setStats(next)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const thumbs = failed ? '–' : formatStatCount(stats?.thumbs ?? null)
  const visitors = failed ? '–' : formatStatCount(stats?.visitors ?? null)
  const thumbed = Boolean(stats?.thumbed)

  async function onThumbClick() {
    if (busy || failed) return
    setBusy(true)
    try {
      const next = await toggleThumb()
      if (next) setStats(next)
    } catch {
      /* keep previous state */
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="site-stats">
      <button
        type="button"
        className="stat-btn"
        aria-pressed={thumbed}
        title={thumbed ? 'Poista peukku' : 'Anna peukku tälle sivulle'}
        aria-label={thumbed ? `Poista peukku, peukkuja ${thumbs}` : `Anna peukku, peukkuja ${thumbs}`}
        disabled={busy || failed}
        onClick={() => void onThumbClick()}
      >
        <span className="stat-icon">{THUMB_ICON}</span>
        <span>{thumbs}</span>
      </button>
      <span className="stat-pill" title="Sivun käyttäjiä" aria-label={`Sivun käyttäjiä ${visitors}`}>
        <span className="stat-icon">{VISITOR_ICON}</span>
        <span>{visitors}</span>
      </span>
    </div>
  )
}
