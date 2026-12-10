const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const send = (cmd: string) => chrome.runtime.sendMessage({ type: 'windower:cmd', cmd }).catch(() => {})

type Grid = { sel: number[]; homes: Record<string, { win: number; index: number }>; opened: number[] }

const tick = (tabs: number[], on: boolean) =>
  chrome.runtime.sendMessage({ type: 'windower:tick', tabs, on }).catch(() => {})

async function render() {
  const { enabled, grid, newWindows } = await chrome.storage.local.get(['enabled', 'grid', 'newWindows'])
  $('newWindows').setAttribute('aria-checked', String(newWindows !== false))
  const g: Grid = { sel: [], homes: {}, opened: [], ...grid }
  const n = await renderList(g)

  $('toggle').setAttribute('aria-checked', String(!!enabled))
  const t = g.sel.length
  $('count').textContent = t
    ? `${t} tab${t === 1 ? '' : 's'} ticked, ${n} window${n === 1 ? '' : 's'} in the grid`
    : 'Nothing ticked'
  for (const id of ['front', 'closeAll', 'arrange']) $<HTMLButtonElement>(id).disabled = !t
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text) node.textContent = text
  return node
}

const checkbox = (checked: boolean, onChange: (on: boolean) => void) => {
  const cb = el('input')
  cb.type = 'checkbox'
  cb.checked = checked
  cb.addEventListener('change', () => onChange(cb.checked))
  return cb
}

/** Every tab in every window, with ticks. Returns how many windows hold ticked tabs. */
async function renderList(g: Grid): Promise<number> {
  const [here] = await chrome.tabs.query({ active: true, currentWindow: true })
  const wins = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })
  const ticked = new Set(g.sel)

  // Grid order = order of each window's first ticked tab
  const tabWin = new Map(wins.flatMap(w => (w.tabs ?? []).map(t => [t.id, w.id] as const)))
  const gridOrder = [...new Set(g.sel.map(id => tabWin.get(id)).filter((id): id is number => id !== undefined))]
  const slot = (id?: number) => (id === undefined ? -1 : gridOrder.indexOf(id))
  const rank = (w: chrome.windows.Window) => (slot(w.id) < 0 ? 1e9 : slot(w.id))
  wins.sort((a, b) => rank(a) - rank(b))
  const label = new Map(wins.map((w, i) => [w.id, `Window ${i + 1}`]))

  $('addHere').hidden = !here || ticked.has(here.id!)

  $('list').replaceChildren(
    ...wins.map(w => {
      const tabs = w.tabs ?? []
      const ids = tabs.map(t => t.id!)
      const count = ids.filter(id => ticked.has(id)).length
      const pos = slot(w.id)

      const box = el('div', pos >= 0 ? 'win linked' : 'win')
      const head = el('div', 'win-head')
      const all = checkbox(count === ids.length, on => tick(ids, on))
      all.indeterminate = count > 0 && count < ids.length
      all.title = 'Tick every tab in this window'
      head.append(all, el('b', '', label.get(w.id)!), el('span', '', `${tabs.length} tab${tabs.length === 1 ? '' : 's'}`))
      if (pos >= 0) head.append(el('span', 'chip', `Grid #${pos + 1}`))
      if (w.incognito) head.append(el('span', 'chip incog', 'Incognito'))
      box.append(head)

      for (const t of tabs) {
        const row = el('label', 'tab')
        row.title = t.url ?? ''
        const icon = el('img')
        icon.alt = ''
        if (t.favIconUrl && !t.favIconUrl.startsWith('chrome://')) icon.src = t.favIconUrl
        else icon.style.visibility = 'hidden'
        icon.onerror = () => (icon.style.visibility = 'hidden')
        row.append(checkbox(ticked.has(t.id!), on => tick([t.id!], on)), icon, el('span', '', t.title || t.url || 'Untitled'))
        // Where it goes when switched off
        const home = g.homes[t.id!]
        if (home && home.win !== w.id) row.append(el('span', 'home', `↩ ${label.get(home.win) ?? 'closed window'}`))
        if (t.id === here?.id) row.append(el('em', '', 'this tab'))
        box.append(row)
      }
      return box
    })
  )
  return gridOrder.length
}

$('addHere').addEventListener('click', async () => {
  const [here] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (here?.id !== undefined) tick([here.id], true)
})

// Keep the list fresh while the popup is open
let pending = 0
const refresh = () => {
  clearTimeout(pending)
  pending = setTimeout(render, 100)
}
chrome.tabs.onCreated.addListener(refresh)
chrome.tabs.onRemoved.addListener(refresh)
chrome.tabs.onUpdated.addListener(refresh)
chrome.tabs.onAttached.addListener(refresh)
chrome.tabs.onMoved.addListener(refresh)
chrome.windows.onRemoved.addListener(refresh)

// Show the real shortcuts, including any you've changed
chrome.commands.getAll().then(cmds => {
  for (const { name, shortcut } of cmds) {
    const el = document.querySelector(`kbd[data-cmd="${name}"]`)
    if (el) el.textContent = shortcut ?? ''
  }
})

$('toggle').addEventListener('click', () => send('toggle'))
$('newWindows').addEventListener('click', e => {
  e.preventDefault() // Stop the wrapping label clicking it twice
  const on = $('newWindows').getAttribute('aria-checked') !== 'true'
  chrome.storage.local.set({ newWindows: on })
})
$('arrange').addEventListener('click', () => send('arrange'))
$('front').addEventListener('click', () => send('front'))
$('closeAll').addEventListener('click', async () => {
  await send('closeAll')
  window.close()
})
$('shortcuts').addEventListener('click', e => {
  e.preventDefault()
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
})

chrome.storage.onChanged.addListener(refresh)
render()

// ---- Synced video controls ----

type Status = { paused: boolean; muted: boolean; volume: number; time: number; duration: number }

const media = (action?: object): Promise<Status[]> =>
  chrome.runtime.sendMessage({ type: 'windower:media', action }).catch(() => [])

const scrub = $<HTMLInputElement>('scrub')
const volume = $<HTMLInputElement>('volume')
let dragging = false
let draggingVol = false
let anyPlaying = false
let allMuted = false

function showMedia(list: Status[]) {
  $('player').hidden = !list.length
  if (!list.length) return

  anyPlaying = list.some(s => !s.paused)
  allMuted = list.every(s => s.muted)
  $('play').textContent = anyPlaying ? 'Pause' : 'Play'
  $('mute').textContent = allMuted ? '🔇' : '🔊'
  $('mute').title = allMuted ? 'Unmute all' : 'Mute all'

  // Volume slider shows the loudest video
  if (!draggingVol) {
    const vol = Math.round(Math.max(...list.map(s => s.volume)) * 100)
    volume.value = String(vol)
    $('vol').textContent = `${vol}%`
  }
  $('vcount').textContent = `${list.length} video${list.length === 1 ? '' : 's'}`

  // Scrubber follows the average position across videos (unless you're dragging it)
  if (!dragging) {
    const avg = list.reduce((sum, s) => sum + (s.time / s.duration) * 100, 0) / list.length
    scrub.value = String(avg)
    $('pct').textContent = `${Math.round(avg)}%`
  }
}

const act = async (action?: object) => showMedia(await media(action))

// Seek live while dragging, but no more than every 150ms
let lastSeek = 0
scrub.addEventListener('input', () => {
  dragging = true
  $('pct').textContent = `${Math.round(Number(scrub.value))}%`
  if (Date.now() - lastSeek < 150) return
  lastSeek = Date.now()
  media({ do: 'seekPct', pct: Number(scrub.value) })
})
scrub.addEventListener('change', async () => {
  await act({ do: 'seekPct', pct: Number(scrub.value) })
  dragging = false
})

volume.addEventListener('input', () => {
  draggingVol = true
  $('vol').textContent = `${volume.value}%`
  media({ do: 'volume', level: Number(volume.value) / 100 })
})
volume.addEventListener('change', async () => {
  await act({ do: 'volume', level: Number(volume.value) / 100 })
  draggingVol = false
})

$('play').addEventListener('click', () => act({ do: anyPlaying ? 'pause' : 'play' }))
$('mute').addEventListener('click', () => act({ do: 'mute', muted: !allMuted }))
$('restart').addEventListener('click', () => act({ do: 'seekPct', pct: 0 }))
document.querySelectorAll<HTMLButtonElement>('[data-skip]').forEach(btn =>
  btn.addEventListener('click', () => act({ do: 'skip', secs: Number(btn.dataset.skip) }))
)

// Keep the scrubber and play state fresh while the popup is open
act()
setInterval(act, 500)
