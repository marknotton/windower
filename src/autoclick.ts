// Buttons to click automatically while Windower is on.
// Each selector only matches when the button is in the state we want,
// so it's safe to keep checking forever.
export const rules: string[] = [
  // Skip button exists from the start, gains mgp_skippable when it's clickable
  '.mgp_adRollSkipButton.mgp_skippable',
  // Cinema toggle: mgp_active means it's already big, so leave it alone
  '.mgp_button.mgp_cinema:not(.mgp_active)'
]

const log = (...args: unknown[]) => console.log('%c[Windower]', 'color:#16a34a', ...args)

const isVisible = (el: HTMLElement) => el.getClientRects().length > 0

// Some players ignore a bare .click() and listen for pointer/mouse events instead
function realClick(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const opts = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: r.left + r.width / 2,
    clientY: r.top + r.height / 2,
    button: 0
  }
  el.dispatchEvent(new PointerEvent('pointerdown', opts))
  el.dispatchEvent(new MouseEvent('mousedown', opts))
  el.dispatchEvent(new PointerEvent('pointerup', opts))
  el.dispatchEvent(new MouseEvent('mouseup', opts))
  el.click()
}

export function startAutoClick(isOn: () => boolean) {
  // Don't hammer the same element if the player is slow to react
  const recent = new WeakMap<Element, number>()
  let queued = false

  const check = () => {
    queued = false
    if (!isOn()) return
    for (const selector of rules) {
      document.querySelectorAll<HTMLElement>(selector).forEach(el => {
        if (!isVisible(el)) return
        const last = recent.get(el) ?? 0
        if (Date.now() - last < 1500) return
        recent.set(el, Date.now())
        log('clicking', selector)
        realClick(el)
      })
    }
  }

  const schedule = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(check)
  }

  // React the moment a class changes (e.g. mgp_skippable gets added)
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style']
  })

  // Backup poll in case the player swaps classes somewhere we can't observe
  setInterval(schedule, 1000)
  schedule()
}
