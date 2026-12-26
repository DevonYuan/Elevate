#!/usr/bin/env node
/**
 * Prints the LAN address and configuration needed to use Elevate on a physical
 * phone with Expo Go. Usage: node scripts/mobile-dev.mjs
 */
import os from 'node:os'

const IGNORED_INTERFACE =
  /^(lo\d*|bridge\d*|utun\d*|awdl\d*|llw\d*|anpi\d*|veth|docker|vmnet\d*|vboxnet\d*|tun\d*|tap\d*|tailscale)/i

function interfacePriority(name) {
  if (/^en0$/i.test(name)) return 0
  if (/^en\d+$/i.test(name)) return 1
  if (/^(wlan|wl|eth|wi-fi)/i.test(name)) return 2
  return 3
}

function findLanAddress() {
  const candidates = []
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (IGNORED_INTERFACE.test(name)) continue
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) {
        candidates.push({ name, address: address.address })
      }
    }
  }
  const isPrivate = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
  const privateCandidates = candidates.filter((candidate) => isPrivate(candidate.address))
  const pool = privateCandidates.length > 0 ? privateCandidates : candidates
  return pool.sort((a, b) => interfacePriority(a.name) - interfacePriority(b.name))[0] ?? null
}

const lan = findLanAddress()
if (!lan) {
  console.log('Could not detect a LAN IPv4 address. Make sure the computer is connected to Wi-Fi/Ethernet.')
  process.exit(0)
}

const ip = lan.address
console.log(`Detected LAN address: ${lan.name} -> ${ip}`)
console.log(`
For Expo Go on a phone (same Wi-Fi as this computer):

1. Update backend/.env (or export the values before starting the backend):
   GITHUB_REDIRECT_URI=http://${ip}:8080/login/oauth2/code/github

2. Update the GitHub OAuth App "Authorization callback URL" to:
   http://${ip}:8080/login/oauth2/code/github
   (Switch it back to http://localhost:8080/login/oauth2/code/github for desktop-only work,
    or use a single HTTPS tunnel URL for both.)

3. Start the backend:
   cd backend && ./mvnw spring-boot:run

4. Start Expo and open the app in Expo Go (SDK 58):
   cd frontend && npx expo start

   The app automatically calls http://${ip}:8080 when launched through Expo Go.
   To override explicitly, set EXPO_PUBLIC_API_URL=http://${ip}:8080.

Optional - opening the Expo web build in the phone's browser instead of Expo Go:
   FRONTEND_URL=http://${ip}:8081/
   CORS_ALLOWED_ORIGINS=http://${ip}:8081
   GITHUB_REDIRECT_URI=http://${ip}:8080/login/oauth2/code/github
`)
