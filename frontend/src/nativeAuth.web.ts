// Web sessions authenticate with cookies, so the native token/browser helpers are no-ops.

export async function loadAuthToken(): Promise<string | null> {
  return null
}

export async function saveAuthToken(_token: string | null): Promise<void> {
}

export async function openExternalBrowser(_url: string): Promise<void> {
}

export async function closeExternalBrowser(): Promise<void> {
}
