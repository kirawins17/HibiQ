/**
 * The bar's liquid: one bead of glass behind its buttons. It flows to the button under the pointer or
 * the keyboard, its leading edge first, so it stretches on the way and settles there; a press on previous
 * or next pinches a drop off the play button, which the pressed one takes in. Everything is a one-shot
 * CSS move of a small element: nothing runs between them, and the bar's one blur is not repeated.
 */
const zoomOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1

/** where `to` sits inside `bar`, in the bar's own px */
function spot(bar: HTMLElement, to: HTMLElement) {
  const z = zoomOf(bar), b = bar.getBoundingClientRect(), r = to.getBoundingClientRect()
  return { x: (r.left - b.left) / z, y: (r.top - b.top) / z, w: r.width / z, h: r.height / z, barW: b.width / z }
}

/** while the bead is out: keeps it round its button when the bar's layout moves under it */
let watch: ResizeObserver | null = null
function stay(bar: HTMLElement, bead: HTMLElement, to: HTMLElement) {
  watch?.disconnect()
  let first = true // an observer reports once on being set up: that is not a move
  watch = new ResizeObserver(() => {
    if (first) return void (first = false)
    if (!bar.isConnected || !bar.contains(to)) return dry(bead)
    bead.dataset.dir = 'none' // it moves with its button, it does not flow to it
    place(bar, bead, to)
  })
  // the bar and its groups: a move of any button comes from one of these changing size
  for (const el of [bar, ...bar.querySelectorAll<HTMLElement>(':scope > div, .transport-buttons, .vpill'), to]) watch.observe(el)
}
function dry(bead: HTMLElement) {
  watch?.disconnect()
  watch = null
  delete bead.dataset.on
}
function place(bar: HTMLElement, bead: HTMLElement, to: HTMLElement) {
  const at = spot(bar, to)
  const pad = to.classList.contains('main') ? 5 : 0
  const left = at.x - pad
  Object.assign(bead.style, { left: `${left}px`, right: `${at.barW - left - at.w - pad * 2}px`, top: `${at.y - pad}px`, height: `${at.h + pad * 2}px` })
}

/** Send the bead to the button holding `target`, or let it dry up when there is none. */
export function flowTo(bar: HTMLElement, target: EventTarget | null) {
  const bead = bar.querySelector<HTMLElement>('.tp-bead')
  if (!bead) return
  const to = target instanceof Element ? target.closest<HTMLElement>('.tbtn:not(.off)') : null
  if (!to || !bar.contains(to)) return dry(bead)
  const left = spot(bar, to).x - (to.classList.contains('main') ? 5 : 0)
  if (!bead.dataset.on) {
    // it wells up where it is needed; it does not cross the bar from wherever it last was
    bead.dataset.dir = 'none'
    void bead.offsetWidth
  } else bead.dataset.dir = left > parseFloat(bead.style.left) ? 'right' : 'left'
  place(bar, bead, to)
  bead.dataset.on = '1'
  stay(bar, bead, to)
}

const SETTLE = { duration: 460, easing: 'cubic-bezier(.3, .7, .3, 1)' }
/** A press: the play button wobbles like gel; previous and next take a drop from it. */
export function pressed(bar: HTMLElement, target: EventTarget | null) {
  const to = target instanceof Element ? target.closest<HTMLElement>('.transport-buttons .tbtn:not(.off)') : null
  const main = bar.querySelector<HTMLElement>('.tbtn.main')
  if (!to || !main) {
    // the rest give like gel under the finger
    if (target instanceof Element) target.closest<HTMLElement>('.tbtn:not(.off)')?.animate({ scale: ['1 1', '1.16 .84', '.94 1.08', '1.03 .98', '1 1'] }, SETTLE)
    return
  }
  if (to === main) return void main.animate({ scale: ['1 1', '1.12 .88', '.95 1.06', '1.02 .98', '1 1'] }, SETTLE)
  const a = spot(bar, main), z = spot(bar, to)
  const way = Math.sign(z.x - a.x)
  const drop = document.createElement('i')
  drop.className = 'tp-drop'
  drop.style.left = `${a.x + a.w / 2 - 9 + way * (a.w / 2 - 12)}px`
  drop.style.top = `${a.y + a.h / 2 - 9}px`
  bar.append(drop)
  const far = z.x + z.w / 2 - (a.x + a.w / 2) - way * (a.w / 2 - 12)
  drop.animate({ translate: ['0', `${far * 0.5}px`, `${far}px`, `${far}px`], scale: ['1 1', '1.8 .62', '1.1 .95', '.2 .2'], opacity: [1, 1, 0.9, 0] }, { duration: 380, easing: 'cubic-bezier(.4, 0, .3, 1)' }).finished.finally(() => drop.remove()).catch(() => {}) // also when the move is cut short
  main.animate({ scale: ['1 1', '1.1 .94', '.97 1.02', '1 1'] }, SETTLE)
  to.animate({ scale: ['1 1', '1 1', '1.16 .9', '.96 1.05', '1 1'] }, { ...SETTLE, duration: 620 })
}
