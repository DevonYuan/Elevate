import { useEffect, useRef } from 'react'
import { useTheme } from '../theme'

/**
 * Animated dot-wave backdrop for the Project of the month hero (web only).
 * Port of the canvas animation from docs/ui-mockups/Elevate-Gallery-Concepts.html.
 */
function HeroCanvas() {
  const { isDark } = useTheme()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const darkRef = useRef(isDark)
  darkRef.current = isDark

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const element: HTMLCanvasElement = canvas
    const context = element.getContext('2d')
    if (!context) return

    let width = 0
    let height = 0
    let frame = 0
    let disposed = false
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    function paint(time: number) {
      if (!width || !height || !context) return
      context.clearRect(0, 0, width, height)
      const light = !darkRef.current
      const prefix = light ? '30,30,30,' : '235,235,235,'
      for (let y = 0; y < height; y += 3) {
        for (let x = Math.floor(width * 0.2); x < width; x += 3) {
          const nx = x / width
          const ny = y / height
          const wave = ny - 0.54 - 0.23 * Math.sin(nx * 8 + time)
          const z =
            Math.sin(nx * 20 + ny * 10 + time) * 0.42 +
            Math.cos(ny * 25 - nx * 13 - time * 0.8) * 0.31 +
            Math.sin((nx + ny) * 35 + time * 0.7) * 0.18
          const ridge = Math.exp(-wave * wave * 14)
          const alpha = (0.1 + Math.max(0, z) * 0.9) * ridge * Math.pow(nx, 1.6)
          const size = 1.1 + Math.max(z, 0) * 1.5
          context.fillStyle = `rgba(${prefix}${alpha})`
          context.fillRect(x, y, size, size)
        }
      }
    }

    function resize() {
      const rect = element.getBoundingClientRect()
      width = element.width = Math.max(1, Math.floor(rect.width))
      height = element.height = Math.max(1, Math.floor(rect.height))
      paint(0)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()

    let lastPaint = -100
    function loop(time: number) {
      if (disposed) return
      frame = requestAnimationFrame(loop)
      if (time - lastPaint > 36) {
        lastPaint = time
        paint(time * 0.00025)
      }
    }

    if (!reduceMotion) frame = requestAnimationFrame(loop)

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: -2,
        pointerEvents: 'none',
      }}
    />
  )
}

export default HeroCanvas
