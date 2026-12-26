import * as SecureStore from 'expo-secure-store'
import * as WebBrowser from 'expo-web-browser'

const TOKEN_KEY = 'elevate.authToken'

let cachedToken: string | null = null

/**
 * Loads the native mobile bearer token from secure storage (cached in memory).
 * Not used on web, where the session uses HttpOnly cookies instead.
 */
export async function loadAuthToken(): Promise<string | null> {
  if (cachedToken !== null) return cachedToken
  try {
    cachedToken = await SecureStore.getItemAsync(TOKEN_KEY)
  } catch {
    cachedToken = null
  }
  return cachedToken
}

export async function saveAuthToken(token: string | null): Promise<void> {
  cachedToken = token
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_KEY, token)
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY)
    }
  } catch {
    // Secure storage may be unavailable in some dev environments; keep the in-memory token.
  }
}

export async function openExternalBrowser(url: string): Promise<void> {
  await WebBrowser.openBrowserAsync(url)
}

export async function closeExternalBrowser(): Promise<void> {
  try {
    await WebBrowser.dismissBrowser()
  } catch {
    // The browser may already be closed by the user.
  }
}
