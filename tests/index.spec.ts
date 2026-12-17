import { describe, it } from 'vitest'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { apply, Config, inject as hostInject, name } from '../src/index.ts'

const DEFAULT_URL = 'http://127.0.0.1:6806/mcp'
const TEST_ROUTE = '/api/dsh-siyuan-connector/test'
const TOKEN_REF = 'SIYUAN_API_TOKEN'

/** Fake Host context recording mcpManager registrations, prompt sections, events, and the settings route. */
function fakeHost(storedToken) {
  let token = storedToken
  const registered = []
  const sections = []
  const listeners = new Map()
  const injectCalls = []
  let route
  const routeDisposers = []
  const rootDisposers = []
  const probeCalls = []
  let probeHandler = () => ({
    ok: false,
    stage: 'connect',
    message: 'fetch failed',
    durationMs: 1,
    closeConfirmed: true,
  })
  const scope = {
    connection: {
      fetch: {
        register(options) {
          route = options
          return async () => { routeDisposers.push(options.path) }
        },
      },
    },
    credentials: {
      resolve: async (ref) => (ref === TOKEN_REF && token !== undefined ? { value: token } : undefined),
    },
    mcpClientHost: undefined,
    effect(fn) { fn() },
  }
  const mcpClientHost = {
    validate(input, path) {
      if (input.serverName !== 'siyuan-probe') throw new Error(`${path.join('.')}: unexpected server name`)
      return { ...input, headers: input.headers ?? {}, toolLoading: input.toolLoading ?? 'eager' }
    },
    async probe(config, options) {
      probeCalls.push({ config, options })
      return probeHandler(config, options)
    },
  }
  scope.mcpClientHost = mcpClientHost
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') rootDisposers.push(dispose)
    },
    mcpManager: {
      register(serverName, entry) {
        const record = { serverName, entry, disposed: false }
        registered.push(record)
        return () => { record.disposed = true }
      },
    },
    mcpClientHost,
    systemPrompt: {
      getSectionOrder(sectionName) { return sectionName === 'MCP_SERVERS' ? 3100 : -1 },
      section(record) {
        const section = { ...record, disposed: false }
        sections.push(section)
        return () => { section.disposed = true }
      },
    },
    credentials: {
      resolve: async (ref) => (ref === TOKEN_REF && token !== undefined ? { value: token } : undefined),
    },
    logger: {
      error() {},
    },
    on(event, listener) {
      listeners.set(event, listener)
      return () => { listeners.delete(event) }
    },
    inject(names, callback) {
      injectCalls.push(names)
      callback(scope)
    },
  }
  return {
    ctx, scope, registered, sections, listeners, injectCalls, routeDisposers, rootDisposers, probeCalls,
    getRoute: () => route,
    setStoredToken(next) { token = next },
    setProbe(handler) { probeHandler = handler },
  }
}

const settle = () => new Promise((resolve) => { setTimeout(resolve, 0) })

function liveConfig(url, toolLoading = 'on-demand') {
  let currentUrl = url
  let currentLoading = toolLoading
  return {
    config: { url: { get: () => currentUrl }, toolLoading: { get: () => currentLoading } },
    setUrl(next) { currentUrl = next },
    setToolLoading(next) { currentLoading = next },
  }
}

async function postJson(route, body, headers = { 'content-type': 'application/json' }) {
  const request = new Request('http://127.0.0.1/api/dsh-siyuan-connector/test', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const response = await route.fetch(request)
  const json = response.status === 200 ? await response.json() : undefined
  return { response, json }
}

describe('dsh-siyuan-connector host plugin', () => {
  it('Config exposes volatile URL and tool loading defaults like an official MCP connector', () => {
    assert.equal(name, 'siyuan')
    assert.deepEqual(hostInject, ['mcpManager', 'mcpClientHost', 'systemPrompt', 'credentials'])
    assert.equal(Config.dict.url.meta.volatile, true)
    assert.equal(Config.dict.toolLoading.meta.volatile, true)

    const defaults = Config({})
    assert.equal(defaults.url.get(), DEFAULT_URL)
    assert.equal(defaults.toolLoading.get(), 'on-demand')

    const custom = Config({ url: 'https://notes.example.com/mcp', toolLoading: 'eager' })
    assert.equal(custom.url.get(), 'https://notes.example.com/mcp')
    assert.equal(custom.toolLoading.get(), 'eager')
  })

  it('apply registers the SiYuan server without Authorization when no token is stored, plus naming guidance', async () => {
    const host = fakeHost()
    apply(host.ctx, Config({}))
    await settle()

    assert.equal(host.registered.length, 1)
    assert.equal(host.registered[0].serverName, 'siyuan')
    assert.deepEqual(host.registered[0].entry, {
      transport: 'streamable-http',
      url: DEFAULT_URL,
      headers: {},
      toolLoading: 'on-demand',
    })

    assert.equal(host.sections.length, 1)
    assert.equal(host.sections[0].name, 'siyuan')
    assert.equal(host.sections[0].order, 3100)
    assert.match(host.sections[0].text, /mcp__siyuan__\*/)
    assert.match(host.sections[0].text, /SiYuan plugin/)

    assert.deepEqual(host.injectCalls, [['connection']])
    const route = host.getRoute()
    assert.equal(route.path, TEST_ROUTE)
    assert.deepEqual([...route.methods], ['POST'])
    assert.equal(route.requestBody, 'buffered')

    // Unloading the plugin disposes every Host registration and removes both event listeners.
    assert.equal(host.rootDisposers.length, 2)
    for (const dispose of host.rootDisposers) dispose()
    assert.equal(host.registered[0].disposed, true)
    assert.equal(host.sections[0].disposed, true)
    assert.equal(host.listeners.size, 0)
  })

  it('registration failures are logged and retried on the next config update', async () => {
    const host = fakeHost()
    const errors = []
    host.ctx.logger = { error: (message, error) => { errors.push({ message, error }) } }
    const register = host.ctx.mcpManager.register
    let fail = true
    host.ctx.mcpManager.register = (...args) => {
      if (fail) throw new Error('duplicate server')
      return register(...args)
    }

    apply(host.ctx, Config({}))
    await settle()
    assert.equal(errors.length, 2)
    assert.match(errors[0].message, /failed to register/)
    assert.equal(host.registered.length, 0)

    fail = false
    host.listeners.get('loader/volatile-update')()
    await settle()
    assert.equal(host.registered.length, 1)
    for (const dispose of host.rootDisposers) dispose()
  })

  it('apply sends the credential template header when a token is stored and follows token presence changes', async () => {
    const host = fakeHost('stored-token')
    apply(host.ctx, Config({}))
    await settle()

    assert.equal(host.registered.length, 1)
    assert.deepEqual(host.registered[0].entry.headers, {
      Authorization: `Token \${credential:${TOKEN_REF}}`,
    })

    // A token rotation keeps the same registration; the manager's template refreshes it.
    host.listeners.get('credentials/reference-updated')(TOKEN_REF)
    await settle()
    assert.equal(host.registered.length, 1)

    // Removing the stored token re-registers the server without an Authorization header.
    host.setStoredToken(undefined)
    host.listeners.get('credentials/reference-updated')(TOKEN_REF)
    await settle()
    assert.equal(host.registered.length, 2)
    assert.equal(host.registered[0].disposed, true)
    assert.equal(host.registered[1].disposed, false)
    assert.deepEqual(host.registered[1].entry.headers, {})

    // Storing a token again switches back to the credential template header.
    host.setStoredToken('new-token')
    host.listeners.get('credentials/reference-updated')(TOKEN_REF)
    await settle()
    assert.equal(host.registered.length, 3)
    assert.equal(host.registered[1].disposed, true)
    assert.deepEqual(host.registered[2].entry.headers, {
      Authorization: `Token \${credential:${TOKEN_REF}}`,
    })

    // Unrelated credential references are ignored.
    host.listeners.get('credentials/reference-updated')('OTHER_TOKEN')
    await settle()
    assert.equal(host.registered.length, 3)
  })

  it('volatile config updates re-register the server with the new URL and tool loading', async () => {
    const host = fakeHost('stored-token')
    const live = liveConfig(DEFAULT_URL)
    apply(host.ctx, live.config)
    await settle()

    live.setUrl('https://notes.example.com/mcp')
    live.setToolLoading('eager')
    host.listeners.get('loader/volatile-update')()
    await settle()

    assert.equal(host.registered.length, 2)
    assert.equal(host.registered[0].disposed, true)
    assert.equal(host.registered[1].disposed, false)
    assert.deepEqual(host.registered[1].entry, {
      transport: 'streamable-http',
      url: 'https://notes.example.com/mcp',
      headers: { Authorization: `Token \${credential:${TOKEN_REF}}` },
      toolLoading: 'eager',
    })
  })

  it('the test route refuses malformed requests and reports validation errors without touching the network', async () => {
    const host = fakeHost()
    apply(host.ctx, Config({}))
    await settle()
    const route = host.getRoute()

    const plain = await postJson(route, { url: DEFAULT_URL, token: 'abc' }, { 'content-type': 'text/plain' })
    assert.equal(plain.response.status, 415)

    const broken = await postJson(route, '{nope')
    assert.equal(broken.response.status, 400)

    const shape = await postJson(route, { url: DEFAULT_URL })
    assert.equal(shape.response.status, 400)

    for (const badURL of ['ftp://127.0.0.1:6806/mcp', 'http://notes.example.com/mcp', 'http://127.0.0.1:6806/api', 'https://notes.example.com/mcp?x=1']) {
      const result = await postJson(route, { url: badURL, token: 'abc123' })
      assert.equal(result.response.status, 200)
      assert.equal(result.json.ok, false)
      assert.equal(result.json.error.code, 'invalidURL', badURL)
    }

    const badToken = await postJson(route, { url: DEFAULT_URL, token: 'has space' })
    assert.equal(badToken.json.ok, false)
    assert.equal(badToken.json.error.code, 'invalidToken')

    // An empty token is valid: the probe reaches the endpoint without an Authorization header.
    const noToken = await postJson(route, { url: 'http://127.0.0.1:1/mcp', token: '' })
    assert.equal(noToken.response.status, 200)
    assert.equal(noToken.json.ok, false)
    assert.equal(noToken.json.error.code, 'unreachable')
    assert.equal(host.probeCalls.length, 1)
    assert.deepEqual(host.probeCalls[0].config.headers, {})
    assert.equal(host.probeCalls[0].config.url, 'http://127.0.0.1:1/mcp')
    assert.equal(host.probeCalls[0].options.timeoutMs, 15_000)
    assert.equal(host.probeCalls[0].options.maxToolNames, 4096)
    assert.equal(host.probeCalls[0].options.maxPages, 64)
  })

  it('the test route uses the official MCP client host probe and maps its outcomes', async () => {
    const host = fakeHost()
    apply(host.ctx, Config({}))
    await settle()
    const route = host.getRoute()

    host.setProbe(() => ({
      ok: true,
      serverInfo: { name: 'siyuan', version: '3.2.0' },
      toolNames: ['search', 'read', 'edit'],
      truncated: false,
      durationMs: 5,
      closeConfirmed: true,
    }))
    const success = await postJson(route, { url: DEFAULT_URL, token: 'abc123' })
    assert.equal(success.json.ok, true)
    assert.deepEqual(success.json.value, { version: '3.2.0', toolCount: 3 })
    assert.deepEqual(host.probeCalls.at(-1).config.headers, { Authorization: 'Token abc123' })

    const noVersion = await (async () => {
      host.setProbe(() => ({
        ok: true,
        toolNames: ['search'],
        truncated: false,
        durationMs: 5,
        closeConfirmed: true,
      }))
      return postJson(route, { url: DEFAULT_URL, token: '' })
    })()
    assert.deepEqual(noVersion.json.value, { toolCount: 1 })

    host.setProbe(() => ({
      ok: true,
      toolNames: [],
      truncated: false,
      durationMs: 5,
      closeConfirmed: true,
    }))
    const empty = await postJson(route, { url: DEFAULT_URL, token: '' })
    assert.equal(empty.json.error.code, 'noExposedTools')

    host.setProbe(() => ({
      ok: false,
      stage: 'connect',
      message: 'HTTP 401 Unauthorized',
      durationMs: 5,
      closeConfirmed: true,
    }))
    const denied = await postJson(route, { url: DEFAULT_URL, token: 'bad' })
    assert.equal(denied.json.error.code, 'denied')

    host.setProbe(() => ({
      ok: false,
      stage: 'connect',
      message: 'MCP operation timed out',
      durationMs: 5,
      closeConfirmed: true,
    }))
    const timeout = await postJson(route, { url: DEFAULT_URL, token: '' })
    assert.equal(timeout.json.error.code, 'timeout')
  })

  it('the test route reuses the saved token only for the saved endpoint, unless removal is requested', async () => {
    const host = fakeHost('stored-token')
    apply(host.ctx, Config({}))
    await settle()
    const route = host.getRoute()

    const changed = await postJson(route, { url: 'https://notes.example.com/mcp', token: '' })
    assert.equal(changed.json.ok, false)
    assert.equal(changed.json.error.code, 'changedURL')

    // Explicit removal skips the saved-token reuse guard and probes without Authorization.
    const removed = await postJson(route, { url: 'http://127.0.0.1:1/mcp', token: '', removeToken: true })
    assert.equal(removed.response.status, 200)
    assert.equal(removed.json.ok, false)
    assert.equal(removed.json.error.code, 'unreachable')
  })

  it('the client bundle registers the bundle config card and drives save and test', async () => {
    const code = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
    let registration
    const sandbox = {
      window: { __ModuleLoader__: { load(reg) { registration = reg } } },
      URL,
      AbortController,
      setTimeout,
      clearTimeout,
    }
    vm.runInNewContext(code, sandbox, { filename: 'client.js' })

    assert.equal(registration.id, 'dsh-siyuan-connector')
    assert.equal(typeof registration.factory, 'function')

    const reactStub = { useId: () => 'id', useSyncExternalStore: () => undefined, useState: () => [undefined, () => {}] }
    const jsxStub = { jsx: () => null, jsxs: () => null, Fragment: 'Fragment' }
    const primitivesStub = new Proxy({}, { get: () => () => null })
    const exports = registration.factory((id) => {
      if (id === 'react') return reactStub
      if (id === 'react/jsx-runtime') return jsxStub
      if (id === '@deepseek-ai/dsh-client-ui-primitives/client') return primitivesStub
      throw new Error(`unexpected require ${id}`)
    })
    assert.equal(typeof exports.apply, 'function')
    assert.deepEqual([...exports.inject], ['slots', 'locale', 'configForms', 'remote', 'remote.credentials'])

    const registeredDictionaries = []
    const registeredSlots = []
    const styles = []
    const disposers = []
    const scopeState = {
      status: 'ready',
      writable: true,
      value: { url: DEFAULT_URL, toolLoading: 'on-demand' },
      revision: 1,
    }
    const mutations = []
    const credentialWrites = []
    const credentialReads = []
    const fetchCalls = []
    const scope = {
      getSnapshot: () => scopeState,
      subscribe: () => () => {},
      mutate: async (ops, revision) => {
        mutations.push({ ops, revision })
        for (const op of ops) {
          if (op.op === 'set') {
            scopeState.value = { ...scopeState.value, [op.path[0]]: op.value }
          } else {
            const next = { ...scopeState.value }
            delete next[op.path[0]]
            scopeState.value = next
          }
        }
        return true
      },
    }
    let described = false
    const ctx = {
      configForms: { get: () => scope },
      remote: {
        credentials: {
          describe: async (refs) => {
            credentialReads.push(refs)
            return { ok: true, value: { [TOKEN_REF]: { configured: described, writable: true } } }
          },
          set: async (ref, value) => { credentialWrites.push({ kind: 'set', ref, value }); described = true },
          unset: async (ref) => { credentialWrites.push({ kind: 'unset', ref }); described = false },
        },
        $on: () => () => {},
      },
      locale: {
        register(namespace, locale, dictionary) {
          registeredDictionaries.push({ namespace, locale, dictionary })
          return () => {}
        },
        bind: () => (key) => key,
      },
      slots: {
        inject(slotName, register) {
          const dispose = register()
          return () => { dispose?.() }
        },
        register(options, component) {
          registeredSlots.push({ options, component })
          return () => {}
        },
      },
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
      },
    }
    sandbox.document = {
      createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
      head: { appendChild: (element) => { styles.push(element) } },
    }
    sandbox.fetch = async (url, init) => {
      fetchCalls.push({ url, init })
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, value: { version: '3.0.0', toolCount: 3 } }),
      }
    }

    exports.apply(ctx)

    assert.equal(registeredDictionaries.length, 8)
    assert.equal(registeredDictionaries.find((entry) => entry.locale === 'zh').namespace, 'siyuanConnection')
    assert.equal(registeredDictionaries.find((entry) => entry.locale === 'zh').dictionary.title, '思源连接')
    assert.equal(registeredDictionaries.find((entry) => entry.locale === 'en').dictionary.title, 'SiYuan connection')
    assert.ok(styles[0].textContent.includes('.syd-card'))

    assert.equal(registeredSlots.length, 1)
    const slot = registeredSlots[0]
    assert.equal(slot.options.name, 'plugins.bundle.config')
    assert.equal(slot.options.key, 'dsh-siyuan-connector')
    assert.equal(slot.options.locale, 'siyuanConnection')
    assert.equal(typeof slot.component, 'function')

    const { controller } = slot.options.inject()
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.equal(controller.getSnapshot().phase, 'ready')
    assert.equal(controller.getSnapshot().tokenConfigured, false)

    // No stored token: the draft is valid and the Host route is asked to probe without Authorization.
    await controller.test()
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, './api/dsh-siyuan-connector/test')
    assert.deepEqual(JSON.parse(fetchCalls[0].init.body), { url: DEFAULT_URL, token: '', removeToken: false })
    assert.equal(controller.getSnapshot().feedback.key, 'connected')

    controller.setUrl('https://notes.example.com/mcp')
    controller.setToken('new-token-123')
    await controller.save()
    assert.deepEqual(JSON.parse(JSON.stringify(mutations)), [{
      ops: [{ op: 'set', path: ['url'], value: 'https://notes.example.com/mcp' }],
    }])
    assert.deepEqual(JSON.parse(JSON.stringify(credentialWrites)), [{ kind: 'set', ref: TOKEN_REF, value: 'new-token-123' }])
    assert.equal(controller.getSnapshot().feedback.key, 'saved')
    assert.equal(controller.getSnapshot().draftUrl, 'https://notes.example.com/mcp')

    await controller.test()
    assert.equal(fetchCalls.length, 2)
    assert.equal(fetchCalls[1].url, './api/dsh-siyuan-connector/test')
    assert.deepEqual(JSON.parse(fetchCalls[1].init.body), { url: 'https://notes.example.com/mcp', token: '', removeToken: false })
    assert.equal(controller.getSnapshot().feedback.key, 'connected')
    assert.deepEqual(JSON.parse(JSON.stringify(controller.getSnapshot().feedback.params)), { count: 3 })

    // Pending removal is still testable: the Host skips the saved token.
    controller.setRemoveToken(true)
    await controller.test()
    assert.equal(fetchCalls.length, 3)
    assert.deepEqual(JSON.parse(fetchCalls[2].init.body), { url: 'https://notes.example.com/mcp', token: '', removeToken: true })

    // Unknown error codes from a newer Host fall back to the generic unavailable message.
    sandbox.fetch = async (url, init) => {
      fetchCalls.push({ url, init })
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: false, error: { code: 'futureErrorCode', message: 'Boom' } }),
      }
    }
    await controller.test()
    assert.equal(controller.getSnapshot().feedback.key, 'unavailable')

    // A failed credential write must roll back the config write instead of leaving a half-applied save.
    controller.discard()
    const credentialApi = ctx.remote.credentials
    const originalSet = credentialApi.set
    credentialApi.set = async (ref, value) => {
      credentialWrites.push({ kind: 'set', ref, value })
      throw new Error('credential store refused the write')
    }
    const mutationsBeforeSetFailure = mutations.length
    controller.setUrl('https://rollback.example.com/mcp')
    controller.setToken('replacement-token')
    await controller.save()
    assert.equal(controller.getSnapshot().feedback.key, 'saveFailed')
    assert.equal(controller.getSnapshot().saved.url, 'https://notes.example.com/mcp')
    assert.equal(controller.getSnapshot().draftUrl, 'https://rollback.example.com/mcp')
    assert.equal(controller.getSnapshot().tokenInput, 'replacement-token')
    assert.equal(scopeState.value.url, 'https://notes.example.com/mcp')
    assert.deepEqual(JSON.parse(JSON.stringify(mutations.slice(mutationsBeforeSetFailure).map((entry) => entry.ops))), [
      [{ op: 'set', path: ['url'], value: 'https://rollback.example.com/mcp' }],
      [{ op: 'set', path: ['url'], value: 'https://notes.example.com/mcp' }],
    ])
    credentialApi.set = originalSet

    // A refused token removal also rolls back the config and keeps the removal checkbox staged for retry.
    controller.discard()
    const originalUnset = credentialApi.unset
    credentialApi.unset = async (ref) => {
      credentialWrites.push({ kind: 'unset', ref })
      return { ok: false }
    }
    controller.setUrl('https://rollback-remove.example.com/mcp')
    controller.setRemoveToken(true)
    await controller.save()
    assert.equal(controller.getSnapshot().feedback.key, 'saveFailed')
    assert.equal(controller.getSnapshot().saved.url, 'https://notes.example.com/mcp')
    assert.equal(controller.getSnapshot().draftUrl, 'https://rollback-remove.example.com/mcp')
    assert.equal(controller.getSnapshot().removeToken, true)
    assert.equal(scopeState.value.url, 'https://notes.example.com/mcp')
    credentialApi.unset = originalUnset

    for (const dispose of disposers) dispose()
  })
})
