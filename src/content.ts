// Runs in every page (and iframe). Catches link clicks before the site does
// and hands them to the background worker. Only import modules nothing else
// imports, so Vite inlines them (content scripts can't load ES modules).

import { startAutoClick } from './autoclick'
import { startMediaSync } from './media'

let enabled = false
let newWindows = true // "Open clicked links in new windows" switch, on unless turned off

chrome.storage.local.get(['enabled', 'newWindows']).then(r => {
  enabled = !!r.enabled
  newWindows = r.newWindows !== false
})
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if (changes.enabled) enabled = !!changes.enabled.newValue
  if (changes.newWindows) newWindows = changes.newWindows.newValue !== false
})

function findLink(e: MouseEvent): HTMLAnchorElement | undefined {
  // composedPath sees through shadow DOM (YouTube and friends)
  for (const el of e.composedPath()) {
    if (el instanceof HTMLAnchorElement && el.href) return el
  }
}

function onClick(e: MouseEvent) {
  if (!enabled || !newWindows || e.button !== 0) return
  // Ignore our own synthetic clicks from the auto-clicker
  if (!e.isTrusted) return
  // Cmd/Ctrl/Shift keep Chrome's own behaviour (new tab, new window)
  if (e.metaKey || e.ctrlKey || e.shiftKey) return
  // Extension was reloaded and this page is orphaned: don't eat the click
  if (!chrome.runtime?.id) return

  const url = linkUrl(e)
  if (!url) return

  e.preventDefault()
  e.stopImmediatePropagation()

  // Option+click: open this one link right here, no new window
  if (e.altKey) return location.assign(url)

  chrome.runtime.sendMessage({ type: 'windower:open', url })
}

/** The http(s) link that was clicked, unless it's a download or same-page #jump */
function linkUrl(e: MouseEvent): string | undefined {
  const a = findLink(e)
  if (!a || a.hasAttribute('download')) return

  const url = new URL(a.href, location.href)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return

  const here = new URL(location.href)
  if (url.hash && url.origin + url.pathname + url.search === here.origin + here.pathname + here.search) return

  return url.href
}

// Middle-click: open this one link right here, no new window
function onMiddleClick(e: MouseEvent) {
  if (!enabled || e.button !== 1 || !e.isTrusted) return
  const url = linkUrl(e)
  if (!url) return
  e.preventDefault()
  e.stopImmediatePropagation()
  location.assign(url)
}

// Link hijacking only in the top page, not in embedded iframes
if (window === window.top) {
  window.addEventListener('click', onClick, true)
  window.addEventListener('auxclick', onMiddleClick, true)
}

// Auto-click skip/cinema buttons whenever Windower is on (iframes included,
// since players are often embedded)
startAutoClick(() => enabled)

// Answer the popup's synced play/pause/scrub controls
startMediaSync()
