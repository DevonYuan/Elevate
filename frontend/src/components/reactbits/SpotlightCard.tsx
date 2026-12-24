import { useEffect, useRef, type ReactNode } from 'react'
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native'

type Props = {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  radius?: number
  spotlightColor?: string
  intensity?: number
  size?: number
}

function asDomElement(node: unknown): HTMLElement | null {
  if (node && typeof node === 'object' && 'addEventListener' in node) {
    return node as HTMLElement
  }
  return null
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
  if (Number.isNaN(parsed)) return [66, 110, 91]
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255]
}

/**
 * Cursor-tracking spotlight and border glow, adapted for Expo/React Native Web
 * from React Bits' SpotlightCard (https://github.com/DavidHDev/react-bits).
 * Native platforms get the plain card surface.
 */
function SpotlightCard({
  children,
  style,
  radius = 12,
  spotlightColor = '#426e5b',
  intensity = 0.18,
  size = 300,
}: Props) {
  const rootRef = useRef<ViewInstance>(null)
  const lightRef = useRef<ViewInstance>(null)
  const edgeRef = useRef<ViewInstance>(null)
  const animateNextFrame = useRef<number | null>(null)
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (Platform.OS !== 'web') return

    const root = asDomElement(rootRef.current)
    const light = asDomElement(lightRef.current)
    const edge = asDomElement(edgeRef.current)
    if (!root || !light || !edge) return

    const [r, g, b] = hexToRgb(spotlightColor)

    const previousShadow = root.style.boxShadow
    root.style.isolation = 'isolate'
    root.style.transition = 'box-shadow 280ms ease'
    light.style.transition = 'opacity 320ms ease'
    light.style.background = `radial-gradient(circle ${size}px at 50% 50%, rgba(${r}, ${g}, ${b}, ${intensity}), rgba(${r}, ${g}, ${b}, ${intensity * 0.35}) 38%, rgba(${r}, ${g}, ${b}, 0) 70%)`
    light.style.opacity = '0'

    edge.style.transition = 'opacity 320ms ease'
    edge.style.padding = '1px'
    edge.style.setProperty(
      '-webkit-mask',
      'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
    )
    edge.style.setProperty('-webkit-mask-composite', 'xor')
    edge.style.setProperty('mask', 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)')
    edge.style.background = `radial-gradient(circle ${size * 0.45}px at 50% 50%, rgba(${r}, ${g}, ${b}, 0.55), rgba(${r}, ${g}, ${b}, 0) 70%)`
    edge.style.opacity = '0'

    const apply = (x: number, y: number) => {
      light.style.background = `radial-gradient(circle ${size}px at ${x}px ${y}px, rgba(${r}, ${g}, ${b}, ${intensity}), rgba(${r}, ${g}, ${b}, ${intensity * 0.35}) 38%, rgba(${r}, ${g}, ${b}, 0) 70%)`
      edge.style.background = `radial-gradient(circle ${size * 0.45}px at ${x}px ${y}px, rgba(${r}, ${g}, ${b}, 0.55), rgba(${r}, ${g}, ${b}, 0) 70%)`
    }

    const handleMove = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      if (animateNextFrame.current !== null) return
      animateNextFrame.current = window.requestAnimationFrame(() => {
        animateNextFrame.current = null
        apply(x, y)
      })
    }

    const handleEnter = (event: PointerEvent) => {
      if (clearTimer.current) {
        clearTimeout(clearTimer.current)
        clearTimer.current = null
      }
      handleMove(event)
      light.style.opacity = '1'
      edge.style.opacity = '1'
      root.style.boxShadow = '0 18px 44px rgba(28, 52, 49, 0.14)'
    }

    const handleLeave = () => {
      clearTimer.current = setTimeout(() => {
        light.style.opacity = '0'
        edge.style.opacity = '0'
        root.style.boxShadow = previousShadow
      }, 60)
    }

    root.addEventListener('pointerenter', handleEnter)
    root.addEventListener('pointermove', handleMove)
    root.addEventListener('pointerleave', handleLeave)

    return () => {
      root.removeEventListener('pointerenter', handleEnter)
      root.removeEventListener('pointermove', handleMove)
      root.removeEventListener('pointerleave', handleLeave)
      if (animateNextFrame.current !== null) window.cancelAnimationFrame(animateNextFrame.current)
      if (clearTimer.current) clearTimeout(clearTimer.current)
    }
  }, [intensity, size, spotlightColor])

  if (Platform.OS !== 'web') {
    return <View style={style}>{children}</View>
  }

  return (
    <View ref={rootRef} style={[styles.root, { borderRadius: radius }, style]}>
      <View
        ref={lightRef}
        pointerEvents="none"
        style={[styles.layer, styles.light, { borderRadius: radius }]}
      />
      {children}
      <View
        ref={edgeRef}
        pointerEvents="none"
        style={[styles.layer, styles.edge, { borderRadius: radius }]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    position: 'relative',
    overflow: 'hidden',
  },
  layer: {
    ...StyleSheet.absoluteFill,
  },
  light: {
    zIndex: -1,
  },
  edge: {
    zIndex: 1,
  },
})

export default SpotlightCard
