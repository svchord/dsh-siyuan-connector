import { describe, it } from 'vitest'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import * as plugin from '../src/index.ts'

const settle = () => new Promise((resolve) => { setTimeout(resolve, 0) })

describe('dsh-siyuan-connector real Cordis integration', () => {
  it('injects official host services, registers the server/guidance/test route, and withdraws them on unload', async () => {
    const ctx = new Context()
    const registered: Array<{ name: string; entry: Record<string, unknown>; disposed: boolean }> = []
    const sections: Array<{ name: string; disposed: boolean }> = []
    const routes: Array<{ path: string }> = []
    const disposedRoutes: string[] = []

    ctx.provide('mcpManager', {
      register(name: string, entry: Record<string, unknown>) {
        const record = { name, entry, disposed: false }
        registered.push(record)
        return () => { record.disposed = true }
      },
    })
    ctx.provide('mcpClientHost', {
      validate(input: Record<string, unknown>) { return input },
      async probe() { return { ok: false, stage: 'connect', message: 'not used', durationMs: 1 } },
    })
    ctx.provide('systemPrompt', {
      getSectionOrder(sectionName: string) { return sectionName === 'MCP_SERVERS' ? 3100 : -1 },
      section(record: { name: string }) {
        const stored = { ...record, disposed: false }
        sections.push(stored)
        return () => { stored.disposed = true }
      },
    })
    ctx.provide('credentials', {
      resolve: async () => undefined,
      describe: async () => ({ configured: false, writable: true }),
      set: async () => {},
      unset: async () => {},
    })
    ctx.provide('connection', {
      fetch: {
        register(options: { path: string }) {
          routes.push(options)
          return async () => { disposedRoutes.push(options.path) }
        },
      },
    })

    const DEVTOOLS_ENTRY = 'C:\\tools\\siyuan-devtools-mcp.js'

    const fiber = ctx.plugin(plugin, { devtoolsEntry: DEVTOOLS_ENTRY })
    await fiber
    await settle()

    assert.equal(registered.length, 2)
    assert.equal(registered[0].name, 'siyuan')
    assert.equal(registered[0].entry.transport, 'streamable-http')
    assert.equal(registered[0].entry.url, 'http://127.0.0.1:6806/mcp')
    assert.deepEqual(registered[0].entry.headers, {})
    assert.equal(registered[1].name, 'siyuan-devtools')
    assert.equal(registered[1].entry.transport, 'stdio')
    assert.equal(registered[1].entry.command, process.execPath)
    assert.deepEqual(registered[1].entry.args, [DEVTOOLS_ENTRY])
    assert.deepEqual(registered[1].entry.env, { SIYUAN_DEVTOOLS_TARGET: 'electron' })
    assert.equal(registered[1].entry.toolLoading, 'on-demand')
    assert.equal(sections.length, 1)
    assert.equal(sections[0].name, 'siyuan')
    assert.equal(routes.length, 2)
    assert.deepEqual(routes.map((route) => route.path), [
      '/api/dsh-siyuan-connector/test',
      '/api/dsh-siyuan-connector/test-devtools',
    ])

    await fiber.dispose()
    await settle()
    assert.equal(registered[0].disposed, true)
    assert.equal(registered[1].disposed, true)
    assert.equal(sections[0].disposed, true)
    assert.deepEqual(disposedRoutes, [
      '/api/dsh-siyuan-connector/test',
      '/api/dsh-siyuan-connector/test-devtools',
    ])
  })
})