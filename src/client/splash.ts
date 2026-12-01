import {requestExpandedMode} from '@devvit/web/client'
import {stagger} from 'motion'
import {animate} from 'motion/mini'
import type {LastNight} from '../shared/api.ts'
import {BEACON, CAMP, H, W} from '../shared/engine.ts'
import {backdrop} from './backdrop.ts'
import {failed, fetchPeek} from './fetch.ts'
import {calm, clamp01, EASE, springy} from './fx.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T
const startBtn = $<HTMLButtonElement>('start-btn')
const stats = $('stats')
const title = document.querySelector('h1') as HTMLElement

startBtn.addEventListener('click', ev => requestExpandedMode(ev, 'game'))
springy(startBtn)
backdrop($<HTMLCanvasElement>('backdrop'), calm)?.light(0, 0.5, 0.3, 0.9)

for (const ch of 'Wayglow') {
  const span = document.createElement('span')
  span.textContent = ch
  span.setAttribute('aria-hidden', 'true')
  title.append(span)
}
if (!calm) {
  animate(
    Array.from(title.children),
    {
      opacity: [0, 1],
      transform: ['translateY(18px)', 'translateY(0px)'],
      filter: ['blur(10px)', 'blur(0px)'],
    },
    {delay: stagger(0.06), duration: 0.7, ease: EASE},
  )
  animate(
    'main > p, main > button',
    {opacity: [0, 1], transform: ['translateY(12px)', 'translateY(0px)']},
    {delay: stagger(0.1, {startDelay: 0.5}), duration: 0.6},
  )
}

/** The game in miniature: a walker lights a path across a strip of valley. */
function mini(): void {
  const canvas = $<HTMLCanvasElement>('mini')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const cols = 7
  const rows = 3
  const route = [14, 15, 8, 9, 10, 3, 4, 5, 12, 13, 20]
  const dpr = Math.min(devicePixelRatio || 1, 3)
  const frame = (now: number): void => {
    if (!calm) requestAnimationFrame(frame)
    const w = canvas.clientWidth
    if (canvas.width !== Math.round(w * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(((w * rows) / cols) * dpr)
    }
    const s = w / cols
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, s * rows)
    const beat = calm ? route.length : (now / 420) % (route.length + 6)
    for (let t = 0; t < cols * rows; t++) {
      const x = (t % cols) * s
      const y = Math.floor(t / cols) * s
      const at = route.indexOf(t)
      const glow =
        at < 0 ? 0 : clamp01(beat - at) * clamp01(route.length + 5 - beat)
      ctx.fillStyle = '#131a3d'
      ctx.beginPath()
      ctx.roundRect(x + 2, y + 2, s - 4, s - 4, s * 0.2)
      ctx.fill()
      if (glow > 0) {
        ctx.globalAlpha = glow
        const g = ctx.createLinearGradient(0, y, 0, y + s)
        g.addColorStop(0, '#7a5a24')
        g.addColorStop(1, '#3a2910')
        ctx.fillStyle = g
        ctx.fill()
        ctx.strokeStyle = 'rgba(255,200,110,0.6)'
        ctx.stroke()
        ctx.globalAlpha = 1
      }
    }
    const i = Math.min(route.length - 1, Math.floor(beat))
    const head = route[i] as number
    const next = route[Math.min(route.length - 1, i + 1)] as number
    const p = beat >= route.length - 1 ? 0 : beat - i
    const hx = ((head % cols) + ((next % cols) - (head % cols)) * p + 0.5) * s
    const hy =
      (Math.floor(head / cols) +
        (Math.floor(next / cols) - Math.floor(head / cols)) * p +
        0.5) *
      s
    const halo = ctx.createRadialGradient(hx, hy, 0, hx, hy, s * 0.9)
    halo.addColorStop(0, 'rgba(255,200,110,0.75)')
    halo.addColorStop(1, 'rgba(255,160,60,0)')
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(hx, hy, s * 0.9, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#fff6dc'
    ctx.beginPath()
    ctx.arc(hx, hy, s * 0.13, 0, Math.PI * 2)
    ctx.fill()
  }
  requestAnimationFrame(frame)
}

/**
 * Last night's valley with the bogs uncovered, in place of the strip: proof
 * that the valley is new every night and that people walked it.
 */
function recap(last: LastNight): void {
  const canvas = $<HTMLCanvasElement>('last-map')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  $('mini').hidden = true
  $('last').hidden = false
  document.querySelector('main')?.classList.add('recap')
  const crossed =
    last.crossed === 0
      ? 'nobody reached the flame'
      : `${last.crossed} reached the flame`
  const note = $('last-note')
  const head = document.createElement('b')
  head.textContent = `Last night, uncovered`
  const bogs = document.createElement('i')
  bogs.textContent = 'Teal marks the bogs.'
  note.replaceChildren(
    head,
    `${last.walkers} ${last.walkers === 1 ? 'walker' : 'walkers'}, ${crossed}, ${last.litPct}% lit. `,
    bogs,
  )
  canvas.setAttribute(
    'aria-label',
    `Map of night ${last.night}: ${last.litPct}% lit, ${last.bogs.length} bogs`,
  )
  const lit = new Set(last.lit)
  const bog = new Set(last.bogs)
  const sunk = new Set(last.sunk)
  const dpr = Math.min(devicePixelRatio || 1, 3)
  const w = canvas.clientWidth
  const s = w / W
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(s * H * dpr)
  const started = performance.now()
  const frame = (now: number): void => {
    // Rows turn over from the camp upward, the way the walk went.
    const t = calm ? 99 : (now - started - 700) / 90
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, s * H)
    for (let i = 0; i < W * H; i++) {
      const x = (i % W) * s
      const y = Math.floor(i / W) * s
      const shown = clamp01(t - (H - 1 - Math.floor(i / W)))
      ctx.beginPath()
      ctx.roundRect(x + 1, y + 1, s - 2, s - 2, s * 0.22)
      ctx.fillStyle = '#131a3d'
      ctx.fill()
      if (shown <= 0) continue
      ctx.globalAlpha = shown
      if (bog.has(i)) {
        ctx.fillStyle = sunk.has(i) ? '#36c9b4' : '#17665f'
        ctx.fill()
      } else if (lit.has(i)) {
        const g = ctx.createLinearGradient(0, y, 0, y + s)
        g.addColorStop(0, '#8a6628')
        g.addColorStop(1, '#3f2c11')
        ctx.fillStyle = g
        ctx.fill()
      }
      if (i === BEACON || i === CAMP) {
        ctx.fillStyle = i === BEACON ? '#ffb547' : '#fff1cf'
        ctx.beginPath()
        ctx.arc(x + s / 2, y + s / 2, s * 0.2, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
    if (t < H + 1) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

async function init(): Promise<void> {
  mini()
  const peek = await fetchPeek()
  if (failed(peek)) return
  if (peek.last) recap(peek.last)
  const out =
    peek.walkersToday === 0
      ? 'nobody has set out yet'
      : peek.walkersToday === 1
        ? '1 walker out'
        : `${peek.walkersToday} walkers out`
  const lit = peek.walkersToday > 0 ? `, valley ${peek.litPct}% lit` : ''
  stats.textContent = `Night ${peek.night}: ${peek.nightName}. ${out.slice(0, 1).toUpperCase()}${out.slice(1)}${lit}${peek.streak > 1 ? `. Your streak: ${peek.streak} nights` : ''}`
  if (peek.status === 'walking') startBtn.textContent = 'Continue your walk'
  else if (peek.status !== 'new') startBtn.textContent = "See tonight's valley"
}

void init()
