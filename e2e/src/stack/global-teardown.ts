import { config } from '../config'
import { readStackState, stopStack } from './stack'

export default async function globalTeardown(): Promise<void> {
  if (config.keepStack) {
    console.log('[e2e] E2E_KEEP_STACK=1 is set; leaving stack running for debugging.')
    return
  }
  const state = readStackState()
  await stopStack(state)
  console.log('[e2e] Stack stopped.')
}
