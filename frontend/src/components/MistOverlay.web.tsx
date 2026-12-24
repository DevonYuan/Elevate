import type { CSSProperties } from 'react'
import { colors } from '../theme'

type Props = {
  direction?: 'vertical' | 'horizontal'
  /** 0–1, how opaque the leading edge is. */
  strength?: number
  /** Fraction of the container the mist covers before fading out. */
  reach?: number
  color?: string
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const value =
    clean.length === 3
      ? clean
          .split('')
          .map((char) => char + char)
          .join('')
      : clean
  const parsed = Number.parseInt(value, 16)
  if (Number.isNaN(parsed)) return [225, 237, 243]
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255]
}

/**
 * Web version of the mockups' CSS linear-gradient mist. The native fallback
 * (MistOverlay.tsx) stacks translucent bands to achieve the same fade.
 */
function MistOverlay({
  direction = 'vertical',
  strength = 0.9,
  reach = 0.64,
  color = colors.mist,
}: Props) {
  const [r, g, b] = hexToRgb(color)
  const rgba = (alpha: number) =>
    `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`
  const stop = (fraction: number) =>
    `${(Math.min(1, Math.max(0, fraction)) * 100).toFixed(2)}%`

  const background =
    direction === 'vertical'
      ? `linear-gradient(180deg, ${rgba(strength)} 0%, ${rgba(strength * 0.86)} ${stop(reach * 0.55)}, ${rgba(0)} ${stop(reach)}, ${rgba(0)} 100%)`
      : `linear-gradient(90deg, ${rgba(strength)} 0%, ${rgba(strength * 0.9)} ${stop(reach * 0.42)}, ${rgba(0)} ${stop(reach)}, ${rgba(0)} 100%)`

  const style: CSSProperties = {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    background,
  }

  return <div aria-hidden style={style} />
}

export default MistOverlay
