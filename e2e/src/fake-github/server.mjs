#!/usr/bin/env node
/**
 * Local fake GitHub server used by the Elevate E2E stack.
 *
 * It implements the small subset of GitHub that the Elevate backend uses:
 *   - OAuth2 authorization-code flow (/login/oauth/authorize, /login/oauth/access_token, /user)
 *   - Public repository statistics (GET /repos/:owner/:repo, with ETag support)
 *   - Star state and star/unstar (GET/PUT/DELETE /user/starred/:owner/:repo)
 *   - Watch state and watch/unwatch (POST /graphql viewerSubscription/updateSubscription)
 *
 * Plus a /__control API used by the Playwright tests to reset state, tune repo
 * stats, seed star/watch state, inject failures and inspect events/calls.
 *
 * This server binds to loopback only and never talks to real GitHub.
 */
import http from 'node:http'
import fs from 'node:fs'
import crypto from 'node:crypto'

const E2E_USER_COOKIE = 'elevate_e2e_user'
const NODE_ID_PREFIX = 'R_e2e_'
const MAX_BODY_BYTES = 1024 * 1024
const MAX_EVENTS = 5000
const MAX_CALLS = 5000

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const next = argv[i + 1]
    if (next && !next.startsWith('--')) {
      args[key] = next
      i += 1
    } else {
      args[key] = 'true'
    }
  }
  return args
}

const args = parseArgs(process.argv.slice(2))
const PORT = Number(args.port ?? process.env.FAKE_GITHUB_PORT ?? 19090)
const HOST = args.host ?? process.env.FAKE_GITHUB_HOST ?? '127.0.0.1'
const CONFIG_PATH = args.config ?? process.env.FAKE_GITHUB_CONFIG ?? ''

if (HOST !== '127.0.0.1' && HOST !== 'localhost' && HOST !== '::1') {
  console.error(`Fake GitHub refuses to bind to non-loopback host "${HOST}"`)
  process.exit(1)
}

function loadSeedConfig() {
  if (!CONFIG_PATH) {
    console.warn('Fake GitHub started without --config; starting with empty user/repo seed data')
    return { users: [], repos: [] }
  }
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
}

const seedConfig = loadSeedConfig()

/* ------------------------------- state ---------------------------------- */

function normalizeRepoKey(owner, repo) {
  return `${String(owner).toLowerCase()}/${String(repo).toLowerCase()}`
}

function encodeNodeId(repoKey) {
  return NODE_ID_PREFIX + Buffer.from(repoKey, 'utf8').toString('base64url')
}

function decodeNodeId(nodeId) {
  if (!nodeId || !nodeId.startsWith(NODE_ID_PREFIX)) return null
  try {
    const decoded = Buffer.from(nodeId.slice(NODE_ID_PREFIX.length), 'base64url').toString('utf8')
    return decoded.includes('/') ? decoded : null
  } catch {
    return null
  }
}

function createRepoEntry(state, owner, repo) {
  const key = normalizeRepoKey(owner, repo)
  return {
    key,
    owner: String(owner).toLowerCase(),
    name: String(repo).toLowerCase(),
    fullName: `${owner}/${repo}`,
    nodeId: encodeNodeId(key),
    available: true,
    stars: 0,
    forks: 0,
    watchers: 0,
    revision: 1,
  }
}

function ensureRepo(state, owner, repo) {
  const key = normalizeRepoKey(owner, repo)
  let entry = state.repos.get(key)
  if (!entry) {
    entry = createRepoEntry(state, owner, repo)
    state.repos.set(key, entry)
  }
  return entry
}

function bumpRepo(repo) {
  repo.revision += 1
}

function applyRepoConfig(state, owner, repo, settings = {}) {
  const entry = ensureRepo(state, owner, repo)
  let changed = false
  if (typeof settings.available === 'boolean' && entry.available !== settings.available) {
    entry.available = settings.available
    changed = true
  }
  for (const field of ['stars', 'forks', 'watchers']) {
    if (settings[field] === undefined || settings[field] === null) continue
    const value = Math.max(0, Math.trunc(Number(settings[field])))
    if (!Number.isFinite(value)) continue
    if (entry[field] !== value) {
      entry[field] = value
      changed = true
    }
  }
  if (settings.fullName && settings.fullName.toLowerCase() === entry.key) {
    entry.fullName = settings.fullName
  }
  if (changed) bumpRepo(entry)
  return entry
}

function createState(seed) {
  const state = {
    users: new Map(),
    repos: new Map(),
    stars: new Map(),
    watches: new Map(),
    codes: new Map(),
    tokens: new Map(),
    expiredLogins: new Set(),
    failures: [],
    events: [],
    calls: [],
    sequence: 0,
  }
  for (const user of seed.users ?? []) {
    state.users.set(String(user.login).toLowerCase(), {
      githubId: Number(user.githubId),
      login: String(user.login),
      name: user.name ?? String(user.login),
      avatarUrl: user.avatarUrl ?? null,
      profileUrl: user.profileUrl ?? `https://github.com/${user.login}`,
    })
  }
  for (const repo of seed.repos ?? []) {
    applyRepoConfig(state, repo.owner, repo.repo, repo)
  }
  return state
}

let state = createState(seedConfig)

function supportKey(login, repoKey) {
  return `${String(login).toLowerCase()}::${repoKey}`
}

function repoSupport(stateRef, repoKey) {
  const stars = {}
  const watches = {}
  for (const [key, value] of stateRef.stars) {
    const [login, keyRepo] = key.split('::')
    if (keyRepo === repoKey) stars[login] = Boolean(value)
  }
  for (const [key, value] of stateRef.watches) {
    const [login, keyRepo] = key.split('::')
    if (keyRepo === repoKey) watches[login] = value === 'SUBSCRIBED'
  }
  return { stars, watches }
}

function recordEvent(stateRef, event) {
  stateRef.sequence += 1
  stateRef.events.push({ id: stateRef.sequence, at: new Date().toISOString(), ...event })
  if (stateRef.events.length > MAX_EVENTS) stateRef.events.shift()
}

function recordCall(stateRef, call) {
  stateRef.calls.push({ at: new Date().toISOString(), ...call })
  if (stateRef.calls.length > MAX_CALLS) stateRef.calls.shift()
}

function consumeFailure(stateRef, { action, login, repoKey }) {
  const index = stateRef.failures.findIndex(
    (failure) =>
      failure.action === action &&
      (!failure.login || failure.login === String(login ?? '').toLowerCase()) &&
      (!failure.repoKey || failure.repoKey === repoKey),
  )
  if (index === -1) return null
  const failure = stateRef.failures[index]
  failure.remaining -= 1
  if (failure.remaining <= 0) stateRef.failures.splice(index, 1)
  return failure
}

function summarize(stateRef) {
  return {
    users: [...stateRef.users.values()],
    repos: [...stateRef.repos.values()].map((repo) => ({
      key: repo.key,
      owner: repo.owner,
      name: repo.name,
      fullName: repo.fullName,
      nodeId: repo.nodeId,
      available: repo.available,
      stars: repo.stars,
      forks: repo.forks,
      watchers: repo.watchers,
      revision: repo.revision,
    })),
    stars: Object.fromEntries(stateRef.stars),
    watches: Object.fromEntries(stateRef.watches),
    failures: stateRef.failures,
    expiredLogins: [...stateRef.expiredLogins],
    events: stateRef.events,
    callsCount: stateRef.calls.length,
  }
}

/* ------------------------------ helpers --------------------------------- */

function sendJson(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  })
  res.end(body)
}

function sendEmpty(res, status, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers })
  res.end()
}

function sendHtml(res, status, html) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(html)
}

function graphqlError(type, message) {
  return {
    data: { repository: null, updateSubscription: null },
    errors: [{ type, message }],
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function readJsonBody(req) {
  const raw = await readBody(req)
  if (!raw.trim()) return {}
  return JSON.parse(raw)
}

function parseCookies(header) {
  const cookies = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (name) cookies[name] = decodeURIComponent(value)
  }
  return cookies
}

function bearerToken(req) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) return null
  return header.slice('Bearer '.length).trim() || null
}

function currentLogin(stateRef, req) {
  const token = bearerToken(req)
  if (!token) return null
  const login = stateRef.tokens.get(token)
  if (!login) return null
  if (stateRef.expiredLogins.has(login)) return null
  return login
}

function repoEtag(repo) {
  return `W/"e2e-${repo.revision}-${repo.stars}-${repo.forks}-${repo.watchers}"`
}

function repoPayload(repo) {
  return {
    id: Number.parseInt(crypto.createHash('sha1').update(repo.key).digest('hex').slice(0, 8), 16),
    node_id: repo.nodeId,
    name: repo.name,
    full_name: repo.fullName,
    private: false,
    owner: { login: repo.owner, type: 'Organization' },
    html_url: `https://github.com/${repo.fullName}`,
    stargazers_count: repo.stars,
    watchers_count: repo.stars,
    forks_count: repo.forks,
    subscribers_count: repo.watchers,
    open_issues_count: 0,
    default_branch: 'main',
  }
}

function isLoopbackHost(host) {
  const normalized = String(host).toLowerCase().replace(/^\[|\]$/g, '')
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '0:0:0:0:0:0:0:1'
  )
}

function splitDecodedPath(pathname) {
  return pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment)
      } catch {
        return segment
      }
    })
}

/* ----------------------------- handlers --------------------------------- */

function handleAuthorize(req, res, url) {
  const redirectUri = url.searchParams.get('redirect_uri')
  if (!redirectUri) {
    sendHtml(res, 400, '<h1>Fake GitHub</h1><p>Missing redirect_uri</p>')
    return
  }
  let redirectUrl
  try {
    redirectUrl = new URL(redirectUri)
  } catch {
    sendHtml(res, 400, '<h1>Fake GitHub</h1><p>Invalid redirect_uri</p>')
    return
  }
  if (!isLoopbackHost(redirectUrl.hostname)) {
    sendHtml(res, 400, '<h1>Fake GitHub</h1><p>Refusing to redirect to a non-loopback host</p>')
    return
  }
  const cookies = parseCookies(req.headers.cookie)
  const login = String(cookies[E2E_USER_COOKIE] ?? url.searchParams.get('e2e_user') ?? '').toLowerCase()
  const user = login ? state.users.get(login) : null
  if (!user) {
    sendHtml(
      res,
      400,
      '<h1>Fake GitHub</h1><p>No E2E user selected. Set the ' +
        E2E_USER_COOKIE +
        ' cookie for the fake GitHub origin before signing in.</p>',
    )
    return
  }
  const code = `e2e_code_${crypto.randomBytes(18).toString('hex')}`
  state.codes.set(code, { login: user.login, redirectUri, expiresAt: Date.now() + 5 * 60_000 })
  recordCall(state, { method: 'GET', path: '/login/oauth/authorize', login: user.login })
  redirectUrl.searchParams.set('code', code)
  const stateParam = url.searchParams.get('state')
  if (stateParam !== null) redirectUrl.searchParams.set('state', stateParam)
  res.writeHead(302, { Location: redirectUrl.toString(), 'Cache-Control': 'no-store' })
  res.end()
}

async function handleToken(req, res, url) {
  let params
  if (req.method === 'GET') {
    params = Object.fromEntries(url.searchParams.entries())
  } else {
    const raw = await readBody(req)
    const contentType = String(req.headers['content-type'] ?? '')
    if (contentType.includes('application/json')) {
      try {
        params = JSON.parse(raw || '{}')
      } catch {
        sendJson(res, 400, { error: 'invalid_request' })
        return
      }
    } else {
      params = Object.fromEntries(new URLSearchParams(raw).entries())
    }
  }
  const failure = consumeFailure(state, { action: 'token', login: null, repoKey: null })
  if (failure) {
    sendJson(res, failure.status, { error: 'injected_failure' })
    return
  }
  const code = String(params.code ?? '')
  const entry = state.codes.get(code)
  if (!entry || entry.expiresAt < Date.now()) {
    state.codes.delete(code)
    sendJson(res, 400, {
      error: 'bad_verification_code',
      error_description: 'The code passed is incorrect or expired.',
    })
    return
  }
  state.codes.delete(code)
  const token = `e2e_gho_${entry.login}_${crypto.randomBytes(12).toString('hex')}`
  state.tokens.set(token, entry.login)
  state.expiredLogins.delete(entry.login)
  recordCall(state, { method: req.method, path: '/login/oauth/access_token', login: entry.login })
  sendJson(res, 200, {
    access_token: token,
    token_type: 'bearer',
    scope: 'read:user,notifications,public_repo',
    expires_in: 3600,
  })
}

function handleUserInfo(req, res) {
  const login = currentLogin(state, req)
  recordCall(state, { method: req.method, path: '/user', login })
  const failure = consumeFailure(state, { action: 'userinfo', login, repoKey: null })
  if (failure) {
    sendJson(res, failure.status, { message: 'Injected failure' })
    return
  }
  if (!login) {
    sendJson(res, 401, { message: 'Bad credentials' })
    return
  }
  const user = state.users.get(login)
  if (!user) {
    sendJson(res, 404, { message: 'Not Found' })
    return
  }
  sendJson(res, 200, {
    login: user.login,
    id: user.githubId,
    node_id: `U_e2e_${user.githubId}`,
    avatar_url: user.avatarUrl,
    html_url: user.profileUrl,
    name: user.name,
    type: 'User',
    public_repos: 1,
  })
}

function handleRepoGet(req, res, owner, repoName) {
  const login = currentLogin(state, req)
  const repo = ensureRepo(state, owner, repoName)
  recordCall(state, { method: req.method, path: `/repos/${repo.key}`, login, repoKey: repo.key })
  const failure = consumeFailure(state, { action: 'repo-get', login, repoKey: repo.key })
  if (failure) {
    sendJson(res, failure.status, { message: 'Injected failure' })
    return
  }
  if (!repo.available) {
    sendJson(res, 404, { message: 'Not Found' })
    return
  }
  const etag = repoEtag(repo)
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' })
    res.end()
    return
  }
  sendJson(res, 200, repoPayload(repo), {
    ETag: etag,
    'Cache-Control': 'no-cache',
    'X-GitHub-Api-Version': '2022-11-28',
  })
}

function handleStarred(req, res, owner, repoName) {
  const login = currentLogin(state, req)
  const repo = ensureRepo(state, owner, repoName)
  recordCall(state, { method: req.method, path: `/user/starred/${repo.key}`, login, repoKey: repo.key })
  if (!login) {
    sendJson(res, 401, { message: 'Requires authentication' })
    return
  }
  if (!repo.available) {
    sendJson(res, 404, { message: 'Not Found' })
    return
  }
  const key = supportKey(login, repo.key)
  if (req.method === 'GET') {
    const failure = consumeFailure(state, { action: 'star-status', login, repoKey: repo.key })
    if (failure) {
      sendJson(res, failure.status, { message: 'Injected failure' })
      return
    }
    if (state.stars.get(key)) {
      sendEmpty(res, 204)
    } else {
      sendJson(res, 404, { message: 'Not Found' })
    }
    return
  }
  if (req.method === 'PUT' || req.method === 'DELETE') {
    const starred = req.method === 'PUT'
    const failure = consumeFailure(state, {
      action: starred ? 'star' : 'unstar',
      login,
      repoKey: repo.key,
    })
    if (failure) {
      sendJson(res, failure.status, { message: 'Injected failure' })
      return
    }
    const current = Boolean(state.stars.get(key))
    if (starred && !current) {
      state.stars.set(key, true)
      repo.stars += 1
      bumpRepo(repo)
      recordEvent(state, { type: 'star', login, repo: repo.key, changed: true })
    } else if (starred) {
      recordEvent(state, { type: 'star', login, repo: repo.key, changed: false })
    } else if (current) {
      state.stars.set(key, false)
      repo.stars = Math.max(0, repo.stars - 1)
      bumpRepo(repo)
      recordEvent(state, { type: 'unstar', login, repo: repo.key, changed: true })
    } else {
      state.stars.set(key, false)
      recordEvent(state, { type: 'unstar', login, repo: repo.key, changed: false })
    }
    sendEmpty(res, 204)
    return
  }
  sendJson(res, 405, { message: 'Method Not Allowed' })
}

async function handleGraphQL(req, res) {
  const login = currentLogin(state, req)
  recordCall(state, { method: 'POST', path: '/graphql', login })
  if (!login) {
    sendJson(res, 401, { message: 'Bad credentials' })
    return
  }
  let body
  try {
    body = await readJsonBody(req)
  } catch {
    sendJson(res, 400, { message: 'Invalid JSON body' })
    return
  }
  const query = String(body.query ?? '')
  const variables = body.variables ?? {}

  if (query.includes('updateSubscription')) {
    const input = variables.input ?? {}
    const nextState = String(input.state ?? '')
    const repoKey = decodeNodeId(String(input.subscribableId ?? ''))
    if (!repoKey) {
      sendJson(res, 200, graphqlError('NOT_FOUND', 'Could not resolve to a Repository'))
      return
    }
    const [owner, name] = repoKey.split('/')
    const repo = ensureRepo(state, owner, name)
    if (!repo.available) {
      sendJson(res, 200, graphqlError('NOT_FOUND', `Could not resolve to a Repository with the name '${owner}/${name}'.`))
      return
    }
    const action = nextState === 'SUBSCRIBED' ? 'watch' : 'unwatch'
    const failure = consumeFailure(state, { action, login, repoKey: repo.key })
    if (failure) {
      sendJson(res, failure.status, { message: 'Injected failure' })
      return
    }
    const key = supportKey(login, repo.key)
    const watching = state.watches.get(key) === 'SUBSCRIBED'
    if (nextState === 'SUBSCRIBED') {
      if (!watching) {
        state.watches.set(key, 'SUBSCRIBED')
        repo.watchers += 1
        bumpRepo(repo)
        recordEvent(state, { type: 'watch', login, repo: repo.key, changed: true })
      } else {
        recordEvent(state, { type: 'watch', login, repo: repo.key, changed: false })
      }
    } else if (watching) {
      state.watches.set(key, 'UNSUBSCRIBED')
      repo.watchers = Math.max(0, repo.watchers - 1)
      bumpRepo(repo)
      recordEvent(state, { type: 'unwatch', login, repo: repo.key, changed: true })
    } else {
      state.watches.set(key, 'UNSUBSCRIBED')
      recordEvent(state, { type: 'unwatch', login, repo: repo.key, changed: false })
    }
    sendJson(res, 200, {
      data: { updateSubscription: { subscribable: { viewerSubscription: nextState } } },
    })
    return
  }

  const owner = String(variables.owner ?? '')
  const name = String(variables.name ?? '')
  if (!owner || !name) {
    sendJson(res, 400, { message: 'Missing owner/name variables' })
    return
  }
  const repo = ensureRepo(state, owner, name)

  if (/repository\s*\(\s*owner\s*:\s*\$owner\s*,\s*name\s*:\s*\$name\s*\)\s*\{\s*id\s*\}/.test(query)) {
    recordCall(state, { method: 'POST', path: `/graphql#repo-id ${repo.key}`, login, repoKey: repo.key })
    if (!repo.available) {
      sendJson(res, 200, graphqlError('NOT_FOUND', `Could not resolve to a Repository with the name '${owner}/${name}'.`))
      return
    }
    sendJson(res, 200, { data: { repository: { id: repo.nodeId } } })
    return
  }

  if (query.includes('viewerSubscription')) {
    recordCall(state, { method: 'POST', path: `/graphql#watch-status ${repo.key}`, login, repoKey: repo.key })
    const failure = consumeFailure(state, { action: 'watch-status', login, repoKey: repo.key })
    if (failure) {
      sendJson(res, failure.status, { message: 'Injected failure' })
      return
    }
    if (!repo.available) {
      sendJson(res, 200, graphqlError('NOT_FOUND', `Could not resolve to a Repository with the name '${owner}/${name}'.`))
      return
    }
    const watching = state.watches.get(supportKey(login, repo.key)) === 'SUBSCRIBED'
    sendJson(res, 200, {
      data: { repository: { viewerSubscription: watching ? 'SUBSCRIBED' : 'UNSUBSCRIBED' } },
    })
    return
  }

  sendJson(res, 400, { message: 'Unsupported GraphQL query' })
}

function handleAvatar(res, file) {
  const login = file.replace(/\.svg$/i, '').replace(/[^a-zA-Z0-9_-]/g, '') || 'user'
  const initial = login.charAt(0).toUpperCase()
  const hue = Number.parseInt(crypto.createHash('sha1').update(login).digest('hex').slice(0, 2), 16) % 360
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="hsl(${hue},55%,62%)"/><text x="32" y="42" font-family="Arial, sans-serif" font-size="30" font-weight="600" text-anchor="middle" fill="#ffffff">${initial}</text></svg>`
  res.writeHead(200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Content-Length': Buffer.byteLength(svg),
    'Cache-Control': 'no-store',
  })
  res.end(svg)
}

/* --------------------------- control handlers --------------------------- */

async function handleControl(req, res, segments, url) {
  const [, ...rest] = segments
  const route = rest.join('/')
  try {
    if (route === 'reset' && req.method === 'POST') {
      state = createState(seedConfig)
      sendJson(res, 200, { ok: true, state: summarize(state) })
      return
    }
    if (route === 'state' && req.method === 'GET') {
      sendJson(res, 200, summarize(state))
      return
    }
    if (route === 'events' && req.method === 'GET') {
      const login = url.searchParams.get('login')
      const repo = url.searchParams.get('repo')
      const type = url.searchParams.get('type')
      const events = state.events.filter(
        (event) =>
          (!login || event.login === login.toLowerCase()) &&
          (!repo || event.repo === repo.toLowerCase()) &&
          (!type || event.type === type),
      )
      sendJson(res, 200, { events })
      return
    }
    if (route === 'calls' && req.method === 'GET') {
      const login = url.searchParams.get('login')
      const repo = url.searchParams.get('repo')
      const calls = state.calls.filter(
        (call) =>
          (!login || call.login === login.toLowerCase()) && (!repo || call.repoKey === repo.toLowerCase()),
      )
      sendJson(res, 200, { calls })
      return
    }
    if (route === 'failures') {
      if (req.method === 'DELETE') {
        state.failures = []
        sendJson(res, 200, { failures: [] })
        return
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req)
        const action = String(body.action ?? '')
        const status = Number(body.status ?? 500)
        if (!action || !Number.isFinite(status)) {
          sendJson(res, 400, { message: 'action and numeric status are required' })
          return
        }
        const login = body.login ? String(body.login).toLowerCase() : null
        const repoKey = body.repo ? String(body.repo).toLowerCase() : null
        state.failures.push({
          action,
          status,
          login,
          repoKey,
          remaining: Math.max(1, Number(body.count ?? 1)),
        })
        sendJson(res, 200, { failures: state.failures })
        return
      }
    }
    if (route === 'tokens/expire' && req.method === 'POST') {
      const body = await readJsonBody(req)
      if (body.login) {
        state.expiredLogins.add(String(body.login).toLowerCase())
      } else {
        for (const login of state.tokens.values()) state.expiredLogins.add(login)
      }
      sendJson(res, 200, { expiredLogins: [...state.expiredLogins] })
      return
    }
    if (route === 'support' && req.method === 'PUT') {
      const body = await readJsonBody(req)
      const login = String(body.login ?? '').toLowerCase()
      const repoSpec = body.repo
      const repoKey =
        typeof repoSpec === 'string'
          ? repoSpec.toLowerCase()
          : repoSpec
            ? normalizeRepoKey(repoSpec.owner, repoSpec.repo ?? repoSpec.name)
            : ''
      if (!login || !repoKey || !repoKey.includes('/')) {
        sendJson(res, 400, { message: 'login and repo are required' })
        return
      }
      if (!state.users.has(login)) {
        sendJson(res, 404, { message: `Unknown fake GitHub user ${login}` })
        return
      }
      const [owner, name] = repoKey.split('/')
      const repo = ensureRepo(state, owner, name)
      const key = supportKey(login, repo.key)
      if (typeof body.starred === 'boolean') {
        const current = Boolean(state.stars.get(key))
        if (body.starred && !current) {
          state.stars.set(key, true)
          repo.stars += 1
          bumpRepo(repo)
        } else if (!body.starred && current) {
          state.stars.set(key, false)
          repo.stars = Math.max(0, repo.stars - 1)
          bumpRepo(repo)
        } else {
          state.stars.set(key, body.starred)
        }
      }
      if (typeof body.watching === 'boolean') {
        const current = state.watches.get(key) === 'SUBSCRIBED'
        if (body.watching && !current) {
          state.watches.set(key, 'SUBSCRIBED')
          repo.watchers += 1
          bumpRepo(repo)
        } else if (!body.watching && current) {
          state.watches.set(key, 'UNSUBSCRIBED')
          repo.watchers = Math.max(0, repo.watchers - 1)
          bumpRepo(repo)
        } else {
          state.watches.set(key, body.watching ? 'SUBSCRIBED' : 'UNSUBSCRIBED')
        }
      }
      sendJson(res, 200, { repo, support: repoSupport(state, repo.key) })
      return
    }
    if (rest[0] === 'repos' && rest.length >= 2) {
      const owner = rest[1]
      const name = rest[2]
      if (!name) {
        sendJson(res, 400, { message: 'repo is required' })
        return
      }
      if (req.method === 'GET') {
        const repo = ensureRepo(state, owner, name)
        sendJson(res, 200, { repo, support: repoSupport(state, repo.key) })
        return
      }
      if (req.method === 'PUT') {
        const body = await readJsonBody(req)
        const repo = applyRepoConfig(state, owner, name, body)
        sendJson(res, 200, { repo, support: repoSupport(state, repo.key) })
        return
      }
    }
    sendJson(res, 404, { message: `Unknown control endpoint: ${req.method} ${url.pathname}` })
  } catch (error) {
    sendJson(res, 400, { message: error instanceof Error ? error.message : 'Invalid control request' })
  }
}

/* ------------------------------ dispatch -------------------------------- */

async function handleRequest(req, res) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${HOST}:${PORT}`}`)
  const segments = splitDecodedPath(url.pathname)

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { status: 'ok' })
      return
    }
    if (segments[0] === '__control') {
      await handleControl(req, res, segments, url)
      return
    }
    if (req.method === 'GET' && url.pathname === '/login/oauth/authorize') {
      handleAuthorize(req, res, url)
      return
    }
    if (
      (req.method === 'POST' || req.method === 'GET') &&
      url.pathname === '/login/oauth/access_token'
    ) {
      await handleToken(req, res, url)
      return
    }
    if (req.method === 'GET' && url.pathname === '/user') {
      handleUserInfo(req, res)
      return
    }
    if (req.method === 'POST' && url.pathname === '/graphql') {
      await handleGraphQL(req, res)
      return
    }
    if (req.method === 'GET' && segments[0] === 'avatars' && segments[1]) {
      handleAvatar(res, segments[1])
      return
    }
    if (segments[0] === 'repos' && segments.length === 3 && req.method === 'GET') {
      handleRepoGet(req, res, segments[1], segments[2])
      return
    }
    if (segments[0] === 'user' && segments[1] === 'starred' && segments.length === 4) {
      handleStarred(req, res, segments[2], segments[3])
      return
    }
    sendJson(res, 404, { message: `Fake GitHub does not implement ${req.method} ${url.pathname}` })
  } catch (error) {
    console.error('Fake GitHub request failed:', error)
    if (!res.headersSent) {
      sendJson(res, 500, { message: 'Internal fake GitHub error' })
    } else {
      res.end()
    }
  }
}

const server = http.createServer((req, res) => {
  void handleRequest(req, res)
})

server.listen(PORT, HOST, () => {
  console.log(
    `Fake GitHub listening on http://${HOST}:${PORT} (users=${state.users.size}, repos=${state.repos.size})`,
  )
})

function shutdown() {
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 1500).unref()
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
