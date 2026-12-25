// Contrast audit for globals.css static tokens (#402).
// Reuses oklchToSrgb from lib/trackColor.ts and derives WCAG relative
// luminance from the gamma-encoded output.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { oklchToSrgb } from './trackColor'
import type { Tint } from './trackColor'

// Inverse sRGB transfer function: gamma-encoded channel → linear light.
const toLinear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4

function luminance(t: Tint): number {
  const [r, g, b] = oklchToSrgb(t).map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function wcagContrast(a: Tint, b: Tint): number {
  const la = luminance(a)
  const lb = luminance(b)
  const lighter = Math.max(la, lb)
  const darker = Math.min(la, lb)
  return (lighter + 0.05) / (darker + 0.05)
}

// ---- Token values from apps/web/app/globals.css --------------------------------
const surface0: Tint = { l: 0.08, c: 0, h: 0 }
const surface1: Tint = { l: 0.11, c: 0.01, h: 280 }
const surface2: Tint = { l: 0.14, c: 0.01, h: 280 }
const surface3: Tint = { l: 0.18, c: 0.01, h: 280 }
const textPrimary: Tint = { l: 0.96, c: 0.01, h: 280 }
const textSecondary: Tint = { l: 0.62, c: 0.02, h: 280 }
const textMuted: Tint = { l: 0.48, c: 0.01, h: 280 }
const accent: Tint = { l: 0.66, c: 0.2, h: 300 }

const surfaces = [surface0, surface1, surface2, surface3]
const surfaceNames = ['surface-0', 'surface-1', 'surface-2', 'surface-3']

describe('token contrast ratios (#402)', () => {
  it.each(surfaces.map((s, i) => [surfaceNames[i], s] as [string, Tint]))(
    '--color-text-primary >= 4.5:1 on %s',
    (_name, surface) => {
      const ratio = wcagContrast(textPrimary, surface)
      expect(ratio).toBeGreaterThanOrEqual(4.5)
    },
  )

  it.each(surfaces.map((s, i) => [surfaceNames[i], s] as [string, Tint]))(
    '--color-text-secondary >= 4.5:1 on %s',
    (_name, surface) => {
      const ratio = wcagContrast(textSecondary, surface)
      expect(ratio).toBeGreaterThanOrEqual(4.5)
    },
  )

  it.each(surfaces.map((s, i) => [surfaceNames[i], s] as [string, Tint]))(
    '--color-accent >= 3:1 on %s',
    (_name, surface) => {
      const ratio = wcagContrast(accent, surface)
      expect(ratio).toBeGreaterThanOrEqual(3)
    },
  )

  it('prints muted ratios (informational only)', () => {
    for (let i = 0; i < surfaces.length; i++) {
      const ratio = wcagContrast(textMuted, surfaces[i])
      // Report but do not assert — changing this token is an owner design call.
      console.log(
        `--color-text-muted on ${surfaceNames[i]}: ${ratio.toFixed(2)}:1`,
      )
    }
  })
})

// ---- The room (decision 14) -----------------------------------------------------
// Read from the stylesheet itself, so a changed value is measured, not a copy.
const css = readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8')
const roomBlock = css.slice(css.indexOf('   Sala: the festival'))

type Paint = Tint & { a: number }

// The value of a custom property: from the room's block first, then the file.
function paint(token: string): Paint {
  const re = new RegExp(`${token}: oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)(?: / ([\\d.]+))?\\)`)
  const m = re.exec(roomBlock) ?? re.exec(css)
  if (!m) throw new Error(`${token} is not an oklch() value in globals.css`)
  return { l: +m[1], c: +m[2], h: +m[3], a: m[4] ? +m[4] : 1 }
}

type Rgb = [number, number, number]
const over = (top: Paint, under: Rgb): Rgb => {
  const t = oklchToSrgb(top)
  return [0, 1, 2].map((i) => t[i] * top.a + under[i] * (1 - top.a)) as Rgb
}
const rgbLuminance = (c: Rgb) => {
  const [r, g, b] = c.map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function ratio(text: Paint, ground: Rgb): number {
  const [a, b] = [rgbLuminance(over(text, ground)), rgbLuminance(ground)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const WHITE: Rgb = [1, 1, 1]
const BLACK: Rgb = [0, 0, 0]
const solid = (token: string) => over(paint(token), BLACK)

describe("the room's own pairs (decision 14)", () => {
  const grounds: Record<string, Rgb> = {
    'the LED screens (--led)': solid('--led'),
    'the desk, menus and drawers (--desk)': solid('--desk'),
    'a key (--key)': solid('--key'),
    // Name plates and "+N" sit on the art: the worst case behind them is white.
    'a plate over the brightest art (--palco-plate)': over(paint('--palco-plate'), WHITE),
    'a tag on a person (--palco-ink)': solid('--palco-ink'),
  }
  const texts = ['--palco-text', '--mut', '--r4-violet-text', '--palco-you']

  it.each(Object.keys(grounds).flatMap((g) => texts.map((t) => [t, g] as const)))(
    '%s >= 4.5:1 on %s',
    (text, ground) => {
      expect(ratio(paint(text), grounds[ground])).toBeGreaterThanOrEqual(4.5)
    },
  )

  it('"Você" is dark on lime >= 4.5:1', () => {
    expect(ratio(paint('--palco-ink'), solid('--palco-you'))).toBeGreaterThanOrEqual(4.5)
  })

  it('the light label of a violet key >= 4.5:1 (Convidar, a cast vote, "ao vivo")', () => {
    const label: Paint = { l: 0.99, c: 0.004, h: 292, a: 1 }
    expect(ratio(label, solid('--r4-violet-fill'))).toBeGreaterThanOrEqual(4.5)
  })
})
