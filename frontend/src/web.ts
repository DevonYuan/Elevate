import { Platform } from 'react-native'

export const isWeb = Platform.OS === 'web'

/**
 * Adds a `data-elevate` attribute on web (via react-native-web's `dataSet`)
 * so the global stylesheet can target hover/animation effects. It is a no-op on
 * native platforms.
 */
export function webAttr(name: string): Record<string, unknown> {
  if (!isWeb) return {}
  return { dataSet: { elevate: name } } as unknown as Record<string, unknown>
}
