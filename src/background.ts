import { layout, type Rect } from './grid'

// The grid is a list of ticked tabs. "Split & tile" gives each ticked tab its
// own window (one ticked tab per window may stay where it is) and tiles them.
// Every tab Windower moves remembers where it came from, so switching off or
// "Close all" puts it back.
interface Home {
  win: number
  index: number // -1 = end of the window (tabs opened from a link click)
}

interface Grid {
  sel: number[] // Ticked tab ids, in grid order
  homes: Record<string, Home> // Tabs moved out of a window, keyed by tab id
  opened: number[] // Tabs Windower itself opened from a link click
}

const KEY = 'grid'
const empty = (): Grid => ({ sel: [], homes: {}, opened: [] })

// Kept in storage.local so reloading the extension doesn't wipe the grid.
// Tab ids don't survive a browser restart, so it's cleared on startup.
async function getGrid(): Promise<Grid> {
  const r = await chrome.storage.local.get(KEY)
  return { ...empty(), ...(r[KEY] as Grid | undefined) }
}

const setGrid = (g: Grid) => chrome.storage.local.set({ [KEY]: g })

const getTab = (id: number) => chrome.tabs.get(id).catch(() => undefined)

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true, windowType: 'normal' })
  return tab
}

async function isEnabled(): Promise<boolean> {
  const r = await chrome.storage.local.get('enabled')
  return !!r.enabled
}

// Run everything one at a time so rapid clicks don't fight over the layout
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn)
  queue = next.catch(() => {})
  return next
}

/** Forget tabs that no longer exist */
async function prune(g: Grid): Promise<Grid> {
  const alive = new Set((await chrome.tabs.query({})).map(t => t.id))
  return {
    sel: g.sel.filter(id => alive.has(id)),
    homes: Object.fromEntries(Object.entries(g.homes).filter(([id]) => alive.has(Number(id)))),
    opened: g.opened.filter(id => alive.has(id))
  }
}

const movedIds = (g: Grid) => Object.keys(g.homes).map(Number)

/** Move tabs back to the windows they came from, in their old order */
async function sendHome(g: Grid, ids: number[]) {
  const order = (h: Home) => (h.index < 0 ? 1e9 : h.index)
  const back = ids
    .flatMap(id => (g.homes[id] ? [{ id, home: g.homes[id] }] : []))
    // Lowest index first rebuilds the old order; "end of window" goes last
    .sort((a, b) => order(a.home) - order(b.home))

  for (const { id, home } of back) {
    delete g.homes[id]
    const win = await chrome.windows.get(home.win).catch(() => undefined)
    if (!win) continue // Its old window was closed, so leave it where it is
    await chrome.tabs.move(id, { windowId: home.win, index: home.index }).catch(() => {})
  }
}

/**
 * Make the windows match the ticks: unticked tabs that were moved go home,
 * ticked tabs that share a window get split out, then everything tiles.
 */
async function arrange() {
  const g = await prune(await getGrid())
  const ticked = new Set(g.sel)

  await sendHome(g, movedIds(g).filter(id => !ticked.has(id)))

  // Group ticked tabs by window
  const byWin = new Map<number, chrome.tabs.Tab[]>()
  for (const id of g.sel) {
    const t = await getTab(id)
    if (t) byWin.set(t.windowId, [...(byWin.get(t.windowId) ?? []), t])
  }

  for (const tabs of byWin.values()) {
    // The active tab stays put if it's ticked, otherwise the first ticked one does
    const keep = tabs.find(t => t.active) ?? tabs[0]
    if (!keep.active) await chrome.tabs.update(keep.id!, { active: true })
    for (const t of tabs) {
      if (t === keep) continue
      g.homes[t.id!] ??= { win: t.windowId, index: t.index }
      await chrome.windows.create({ tabId: t.id, focused: false }).catch(() => {})
    }
  }

  await setGrid(g)
  await tile()
}

/** Put every moved tab back. Ticks are kept so switching on again rebuilds the grid. */
async function restoreAll() {
  const g = await prune(await getGrid())
  await sendHome(g, movedIds(g))
  await setGrid(g)
}

async function setEnabled(on: boolean) {
  await chrome.storage.local.set({ enabled: on })
  await paintBadge(on)
  if (!on) return restoreAll()

  // Nothing ticked yet: start with the tab you're on
  const g = await getGrid()
  const here = await activeTab()
  if (!g.sel.length && here?.id !== undefined) {
    g.sel.push(here.id)
    await setGrid(g)
  }
  await arrange()
}

async function paintBadge(on: boolean) {
  await chrome.action.setBadgeText({ text: on ? 'ON' : '' })
  await chrome.action.setBadgeBackgroundColor({ color: '#16a34a' })
  await chrome.action.setTitle({ title: on ? 'Windower: on' : 'Windower: off' })
}

/** Work area (minus menu bar and Dock) of the display the first window is on */
async function workAreaFor(win?: chrome.windows.Window): Promise<Rect> {
  const displays = await chrome.system.display.getInfo()
  const primary = displays.find(d => d.isPrimary) ?? displays[0]
  if (!win || win.left === undefined || win.top === undefined) return primary.workArea

  const cx = win.left + (win.width ?? 0) / 2
  const cy = win.top + (win.height ?? 0) / 2
  const hit = displays.find(({ bounds: b }) =>
    cx >= b.left && cx < b.left + b.width && cy >= b.top && cy < b.top + b.height
  )
  return (hit ?? primary).workArea
}

/** Windows holding ticked tabs, in grid order */
async function gridWindows(): Promise<chrome.windows.Window[]> {
  const { sel } = await getGrid()
  const tabs = await Promise.all(sel.map(getTab))
  const ids = [...new Set(tabs.flatMap(t => (t ? [t.windowId] : [])))]
  const wins = await Promise.all(ids.map(id => chrome.windows.get(id).catch(() => undefined)))
  return wins.filter((w): w is chrome.windows.Window => !!w)
}

async function tile() {
  const wins = await gridWindows()
  if (!wins.length) return

  const rects = layout(wins.length, await workAreaFor(wins[0]))
  await Promise.all(
    wins.map(async (win, i) => {
      // Maximised/fullscreen windows ignore bounds until they're normal again
      if (win.state !== 'normal') await chrome.windows.update(win.id!, { state: 'normal' })
      await chrome.windows.update(win.id!, rects[i])
    })
  )
}

async function openInNewWindow(url: string, from: chrome.tabs.Tab) {
  if (!(await isEnabled())) return
  const { newWindows } = await chrome.storage.local.get('newWindows')
  if (newWindows === false) return

  const g = await getGrid()
  if (from.id !== undefined && !g.sel.includes(from.id)) g.sel.push(from.id)

  const win = await chrome.windows.create({ url, focused: true, type: 'normal', incognito: from.incognito })
  const id = win?.tabs?.[0]?.id
  if (id !== undefined) {
    g.sel.push(id)
    g.opened.push(id)
    // Switching off folds it back into the window you clicked from
    g.homes[id] = { win: from.windowId, index: -1 }
  }

  await setGrid(g)
  await tile()
}

/** Popup checkboxes: tick or untick tabs. Moves happen on "Split & tile". */
async function setTicked(ids: number[], on: boolean) {
  const g = await getGrid()
  if (on) {
    for (const id of ids) if (!g.sel.includes(id)) g.sel.push(id)
  } else {
    g.sel = g.sel.filter(id => !ids.includes(id))
  }
  await setGrid(g)
}

// Everything the popup and the keyboard shortcuts can trigger
const commands: Record<string, () => Promise<unknown>> = {
  toggle: async () => setEnabled(!(await isEnabled())),
  // Split ticked tabs into windows and tile. Switches on if it was off.
  arrange: async () => ((await isEnabled()) ? arrange() : setEnabled(true)),
  // Raise every grid window above other apps (un-minimising them), then re-tile
  front: async () => {
    const wins = await gridWindows()
    // Reverse so the first window ends up focused on top
    for (const w of [...wins].reverse()) {
      await chrome.windows.update(w.id!, { state: 'normal', focused: true }).catch(() => {})
    }
    await tile()
  },
  // Close the tabs Windower opened, put every other moved tab back, untick everything
  closeAll: async () => {
    const g = await prune(await getGrid())
    await setGrid(empty()) // Clear first so the close events don't re-tile mid-close
    await chrome.tabs.remove(g.opened).catch(async () => {
      await Promise.all(g.opened.map(id => chrome.tabs.remove(id).catch(() => {})))
    })
    await sendHome(g, movedIds(g).filter(id => !g.opened.includes(id)))
  }
}

chrome.commands.onCommand.addListener(cmd => {
  if (commands[cmd]) serial(commands[cmd])
})

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'windower:open' && typeof msg.url === 'string' && sender.tab) {
    serial(() => openInNewWindow(msg.url, sender.tab!))
  }
  if (msg?.type === 'windower:cmd' && commands[msg.cmd]) serial(commands[msg.cmd])
  if (msg?.type === 'windower:tick' && Array.isArray(msg.tabs)) serial(() => setTicked(msg.tabs, !!msg.on))
  if (msg?.type === 'windower:media') {
    broadcastMedia(msg.action).then(reply)
    return true // Async reply
  }
})

/**
 * Send a video action (or just a status ping) to every ticked tab.
 * Returns each one's video status, skipping tabs without video.
 */
async function broadcastMedia(action?: unknown) {
  const { sel } = await getGrid()
  const results = await Promise.all(
    sel.map(id => chrome.tabs.sendMessage(id, { type: 'windower:media', action }).catch(() => undefined))
  )
  return results.filter(Boolean)
}

// A ticked tab closed: forget it and re-tile the rest
chrome.tabs.onRemoved.addListener(id =>
  serial(async () => {
    const g = await getGrid()
    const was = g.sel.includes(id)
    g.sel = g.sel.filter(x => x !== id)
    g.opened = g.opened.filter(x => x !== id)
    delete g.homes[id]
    await setGrid(g)
    if (was && (await isEnabled())) await tile()
  })
)

// Chrome swaps a tab for a new id when it uses a prerendered page: follow it
chrome.tabs.onReplaced.addListener((added, removed) =>
  serial(async () => {
    const g = await getGrid()
    const swap = (x: number) => (x === removed ? added : x)
    g.sel = g.sel.map(swap)
    g.opened = g.opened.map(swap)
    if (g.homes[removed]) {
      g.homes[added] = g.homes[removed]
      delete g.homes[removed]
    }
    await setGrid(g)
  })
)

// Browser restart: old tab ids are meaningless now
chrome.runtime.onStartup.addListener(async () => {
  await setGrid(empty())
  await paintBadge(await isEnabled())
})

// Extension reloaded/updated: keep the grid, minus anything that's gone
chrome.runtime.onInstalled.addListener(() =>
  serial(async () => {
    // Carry over ticks from 0.9's per-window links
    const { links } = await chrome.storage.local.get('links')
    const g = await getGrid()
    if (Array.isArray(links)) {
      for (const l of links as { tab: number }[]) if (!g.sel.includes(l.tab)) g.sel.push(l.tab)
      await chrome.storage.local.remove('links')
    }
    await setGrid(await prune(g))
    await paintBadge(await isEnabled())
  })
)
