import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { Platform, useColorScheme } from 'react-native'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export type ThemeColors = {
  bg: string
  rail: string
  surface: string
  subtle: string
  line: string
  lineStrong: string
  fg: string
  muted: string
  accent: string
  onAccent: string
  spot: string
  hero: string
  heroFade: string
  graph: string
  graphLow: string
  shadow: string
  danger: string
  placeholder: string
  backdrop: string
}

/** Dark palette (default), matching docs/ui-mockups/Elevate-Gallery-Concepts.html. */
export const darkColors: ThemeColors = {
  bg: '#111111',
  rail: '#171717',
  surface: '#1b1b1b',
  subtle: '#242424',
  line: '#303030',
  lineStrong: '#484848',
  fg: '#ededed',
  muted: '#a4a4a4',
  accent: '#efefef',
  onAccent: '#161616',
  spot: 'rgba(255, 255, 255, 0.14)',
  hero: '#1b1b1b',
  heroFade: 'rgba(27, 27, 27, 0.95)',
  graph: '#bcbcbc',
  graphLow: '#565656',
  shadow: 'rgba(0, 0, 0, 0.33)',
  danger: '#ff9b9b',
  placeholder: '#6f6f6f',
  backdrop: 'rgba(0, 0, 0, 0.62)',
}

export const lightColors: ThemeColors = {
  bg: '#f8f8f7',
  rail: '#f0f0ef',
  surface: '#ffffff',
  subtle: '#eaeae8',
  line: '#dededc',
  lineStrong: '#b6b6b3',
  fg: '#20201f',
  muted: '#666663',
  accent: '#20201f',
  onAccent: '#ffffff',
  spot: 'rgba(30, 30, 30, 0.075)',
  hero: '#eeefed',
  heroFade: 'rgba(238, 239, 237, 0.96)',
  graph: '#5b5b58',
  graphLow: '#b9b9b6',
  shadow: 'rgba(0, 0, 0, 0.07)',
  danger: '#b3261e',
  placeholder: '#9a9a96',
  backdrop: 'rgba(0, 0, 0, 0.35)',
}

export const fontMono =
  Platform.OS === 'web' ? 'ui-monospace, SFMono-Regular, Menlo, Roboto Mono, monospace' : 'Menlo'

const STORAGE_KEY = 'elevate-theme'
const isWeb = Platform.OS === 'web'

function readStoredMode(): ThemeMode {
  if (!isWeb || typeof localStorage === 'undefined') return 'dark'
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
  } catch {
    // Ignore storage access failures.
  }
  return 'dark'
}

function applyCssVariables(colors: ThemeColors, resolved: ResolvedTheme) {
  if (!isWeb || typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = resolved
  root.style.colorScheme = resolved
  const variables: Record<string, string> = {
    '--el-bg': colors.bg,
    '--el-rail': colors.rail,
    '--el-surface': colors.surface,
    '--el-subtle': colors.subtle,
    '--el-line': colors.line,
    '--el-line-strong': colors.lineStrong,
    '--el-fg': colors.fg,
    '--el-muted': colors.muted,
    '--el-accent': colors.accent,
    '--el-on-accent': colors.onAccent,
    '--el-spot': colors.spot,
    '--el-hero': colors.hero,
    '--el-hero-fade': colors.heroFade,
    '--el-graph': colors.graph,
    '--el-graph-low': colors.graphLow,
    '--el-shadow': colors.shadow,
  }
  for (const [name, value] of Object.entries(variables)) {
    root.style.setProperty(name, value)
  }
}

const GLOBAL_CSS = `
html, body, #root { height: 100%; }
body {
  margin: 0;
  background: var(--el-bg);
  color: var(--el-fg);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
* { -webkit-tap-highlight-color: transparent; }
[role="button"]:focus-visible, input:focus-visible, a:focus-visible {
  outline: 2px solid var(--el-fg);
  outline-offset: 3px;
}
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--el-line-strong); border-radius: 4px; }

[data-elevate="hero"] { position: relative; isolation: isolate; }
/* Display headings use tight negative tracking, which cramps the word space.
   Widen it proportionally so multi-word headings ("My projects.") read evenly. */
[data-elevate="page-heading"] { word-spacing: 0.2em; }
[data-elevate="hero-fade"] {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, var(--el-hero) 3%, var(--el-hero-fade) 24%, transparent 92%);
}
[data-elevate="hero-shine"] {
  background: linear-gradient(100deg, var(--el-muted), var(--el-fg), var(--el-muted), var(--el-fg));
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  background-size: 250% auto;
  animation: el-shine 7s linear infinite;
}
@keyframes el-shine { to { background-position: 250% center; } }

[data-elevate="project"] {
  position: relative;
  isolation: isolate;
  transition: border-color .2s, box-shadow .2s;
}
[data-elevate="project"]:hover {
  border-color: var(--el-line-strong) !important;
  box-shadow: 0 7px 17px var(--el-shadow);
}
[data-elevate="project"]::before {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(230px circle at 50% 50%, var(--el-spot), transparent 75%);
  opacity: 0;
  pointer-events: none;
  z-index: -1;
  transition: opacity .2s;
}
[data-elevate="project"]:hover::before { opacity: 1; }

[data-elevate="gallery-card"] {
  transition: transform .5s cubic-bezier(.2, .78, .12, 1), opacity .3s;
  will-change: transform;
}
[data-elevate="cover"] { overflow: hidden; }
[data-elevate="cover"] > div { transition: transform .5s cubic-bezier(.2, .7, .25, 1), filter .3s; }
[data-elevate="cover"]:hover [data-elevate="cover-img"] > div {
  transform: scale(1.055);
  filter: saturate(1.08);
}
[data-elevate="bar"] {
  background: linear-gradient(var(--el-graph), var(--el-graph-low));
  border-radius: 2px 2px 0 0;
}
[data-elevate="nav-item"]:hover, [data-elevate="filter-item"]:hover {
  color: var(--el-fg);
  border-color: var(--el-line);
  background: var(--el-subtle);
}
[data-elevate="tab"]:hover { color: var(--el-fg); }
[data-elevate="link"]:hover { border-bottom-color: var(--el-fg) !important; }
[data-elevate="cover-button"]:hover { opacity: .9; }
@media (prefers-reduced-motion: reduce) {
  *, *::before { animation: none !important; transition: none !important; }
}
`

function installWebStyles() {
  if (!isWeb || typeof document === 'undefined') return
  if (document.getElementById('elevate-global-styles')) return
  const style = document.createElement('style')
  style.id = 'elevate-global-styles'
  style.textContent = GLOBAL_CSS
  document.head.appendChild(style)
}

type ThemeContextValue = {
  mode: ThemeMode
  resolved: ResolvedTheme
  colors: ThemeColors
  setMode: (mode: ThemeMode) => void
  toggleMode: () => void
  isDark: boolean
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  resolved: 'dark',
  colors: darkColors,
  setMode: () => {},
  toggleMode: () => {},
  isDark: true,
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme()
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode)

  const resolved: ResolvedTheme =
    mode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : mode
  const colors = resolved === 'dark' ? darkColors : lightColors

  useEffect(() => {
    installWebStyles()
  }, [])

  useEffect(() => {
    applyCssVariables(colors, resolved)
  }, [colors, resolved])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    if (isWeb && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // Ignore storage access failures.
      }
    }
  }, [])

  const toggleMode = useCallback(() => {
    setMode(resolved === 'dark' ? 'light' : 'dark')
  }, [resolved, setMode])

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, resolved, colors, setMode, toggleMode, isDark: resolved === 'dark' }),
    [mode, resolved, colors, setMode, toggleMode],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext)
}

