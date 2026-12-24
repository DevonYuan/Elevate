import { StyleSheet, View } from 'react-native'
import { colors } from '../theme'

type Props = {
  direction?: 'vertical' | 'horizontal'
  /** 0–1, how opaque the leading edge is. */
  strength?: number
  /** Fraction of the container the mist covers before fading out. */
  reach?: number
  color?: string
}

const STEPS = 28

function alphaToHex(alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha))
  return Math.round(clamped * 255)
    .toString(16)
    .padStart(2, '0')
}

/**
 * A dependency-free stand-in for the CSS linear-gradient mist used in the
 * mockups: stacked translucent bands that fade from the leading edge out.
 */
function MistOverlay({
  direction = 'vertical',
  strength = 0.9,
  reach = 0.64,
  color = colors.mist,
}: Props) {
  const vertical = direction === 'vertical'
  const bands = Array.from({ length: STEPS }, (_, index) => {
    const t = index / STEPS
    const alpha = t < reach ? strength * Math.pow(1 - t / reach, 1.45) : 0
    return { alpha, index }
  })

  return (
    <View
      pointerEvents="none"
      style={[styles.overlay, vertical ? styles.vertical : styles.horizontal]}
    >
      {bands.map(({ alpha, index }) => (
        <View
          key={index}
          style={[
            styles.band,
            {
              backgroundColor: `${color}${alphaToHex(alpha)}`,
              flex: 1,
            },
          ]}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
  },
  vertical: {
    flexDirection: 'column',
  },
  horizontal: {
    flexDirection: 'row',
  },
  band: {
    flex: 1,
  },
})

export default MistOverlay
