// Synced video controls. Runs in every frame; each frame only answers if it
// actually has a video, so the popup gets one answer per window.

export type MediaAction =
  | { do: 'play' }
  | { do: 'pause' }
  | { do: 'seekPct'; pct: number }
  | { do: 'skip'; secs: number }
  | { do: 'mute'; muted: boolean }
  | { do: 'volume'; level: number }

export interface MediaStatus {
  paused: boolean
  muted: boolean
  volume: number
  time: number
  duration: number
}

/** The biggest visible video with a real duration (skips tiny previews) */
function mainVideo(): HTMLVideoElement | undefined {
  let best: HTMLVideoElement | undefined
  let bestArea = 0
  document.querySelectorAll('video').forEach(v => {
    if (!Number.isFinite(v.duration) || v.duration <= 0) return
    const r = v.getBoundingClientRect()
    const area = r.width * r.height
    if (area > bestArea) {
      best = v
      bestArea = area
    }
  })
  return best
}

function apply(v: HTMLVideoElement, a: MediaAction) {
  switch (a.do) {
    case 'play':
      v.play().catch(() => {})
      break
    case 'pause':
      v.pause()
      break
    case 'seekPct':
      v.currentTime = (v.duration * Math.min(100, Math.max(0, a.pct))) / 100
      break
    case 'skip':
      v.currentTime = Math.min(v.duration, Math.max(0, v.currentTime + a.secs))
      break
    case 'mute':
      v.muted = a.muted
      break
    case 'volume':
      v.volume = Math.min(1, Math.max(0, a.level))
      // Dragging volume up should be audible, so unmute too
      if (a.level > 0) v.muted = false
      break
  }
}

export function startMediaSync() {
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'windower:media') return
    const v = mainVideo()
    if (!v) return // Stay quiet so a frame that has the video can answer
    if (msg.action) apply(v, msg.action as MediaAction)
    const status: MediaStatus = { paused: v.paused, muted: v.muted, volume: v.volume, time: v.currentTime, duration: v.duration }
    reply(status)
  })
}
