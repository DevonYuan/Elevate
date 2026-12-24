import { Platform } from 'react-native'

// Palette and type scale follow the painted "Elevate" mockups in docs/ui-mockups:
// soft blue-grey paper, pine ink, and Instrument Serif headlines.
export const colors = {
  ink: '#1c3431',
  text: '#1c3431',
  muted: '#4a6263',
  background: '#f6f9f8',
  paper: '#f6f9f8',
  surface: '#ffffff',
  card: '#ffffff',
  border: '#b7c9c8',
  line: '#b7c9c8',
  accent: '#213e35',
  accentHover: '#2f5045',
  accentForeground: '#ffffff',
  pine: '#426e5b',
  chipBackground: 'transparent',
  chipText: '#1c3431',
  subtleBackground: '#e8f0ee',
  linkUnderline: '#7fa39a',
  danger: '#a33a2b',
  placeholder: '#7b9290',
  sky: '#dce5e9',
  mist: '#e1edf3',
  sand: '#faf9f5',
  overlay: '#132825',
  onAccent: '#ffffff',
} as const

const serifStack = "Instrument Serif, Georgia, 'Times New Roman', serif"
const sansStack =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

export const fonts = {
  serif: Platform.select({ web: serifStack, default: 'serif' }),
  sans: Platform.select({ web: sansStack, default: undefined }),
  serifFamily: 'Instrument Serif',
  sansFamily: 'Inter',
} as const

export const layout = {
  maxWidth: 1168,
  gutter: 24,
  radius: 12,
} as const
