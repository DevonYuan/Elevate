import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Animated,
  Easing,
  Platform,
  View,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native'

type Props = {
  children: ReactNode
  delay?: number
  duration?: number
  distance?: number
  threshold?: number
  style?: StyleProp<ViewStyle>
}

function asDomElement(node: unknown): HTMLElement | null {
  if (node && typeof node === 'object' && 'addEventListener' in node) {
    return node as HTMLElement
  }
  return null
}

/**
 * Scroll-triggered fade + rise, adapted for Expo/React Native Web from
 * React Bits' FadeContent (https://github.com/DavidHDev/react-bits).
 * On native platforms it plays once on mount; on web it waits for the
 * element to enter the viewport via IntersectionObserver.
 */
function FadeContent({
  children,
  delay = 0,
  duration = 750,
  distance = 24,
  threshold = 0.12,
  style,
}: Props) {
  const containerRef = useRef<ViewInstance>(null)
  const [progress] = useState(() => new Animated.Value(0))

  useEffect(() => {
    const reduceMotion =
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reduceMotion) {
      progress.setValue(1)
      return
    }

    let started = false
    let observer: IntersectionObserver | null = null

    const play = () => {
      if (started) return
      started = true
      Animated.timing(progress, {
        toValue: 1,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start()
    }

    if (Platform.OS === 'web' && typeof IntersectionObserver !== 'undefined') {
      const node = asDomElement(containerRef.current)
      if (node) {
        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                play()
                observer?.disconnect()
                observer = null
                break
              }
            }
          },
          { threshold },
        )
        observer.observe(node)
      } else {
        play()
      }
    } else {
      play()
    }

    return () => {
      observer?.disconnect()
    }
  }, [delay, duration, progress, threshold])

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [distance, 0],
  })

  return (
    <View ref={containerRef} style={style}>
      <Animated.View style={{ opacity: progress, transform: [{ translateY }] }}>
        {children}
      </Animated.View>
    </View>
  )
}

export default FadeContent
