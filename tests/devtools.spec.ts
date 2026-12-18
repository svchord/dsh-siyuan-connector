import { describe, it } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolveDevtoolsLaunch, testDevtoolsConnection } from '../src/devtools.ts'
import { SiYuanError } from '../src/siyuan.ts'

describe('developer tools launch resolution', () => {
  it('prefers the configured entry path, then the environment override', () => {
    const configured = resolveDevtoolsLaunch({
      entry: 'C:\\configured\\siyuan-devtools-mcp.js',
      env: { SIYUAN_DEVTOOLS_MCP_ENTRY: 'C:\\environment\\siyuan-devtools-mcp.js' },
      resolvePackage: () => 'C:\\package\\dist\\bin\\siyuan-devtools-mcp.js',
    })
    assert.deepEqual(configured, {
      command: process.execPath,
      args: ['C:\\configured\\siyuan-devtools-mcp.js'],
      env: { SIYUAN_DEVTOOLS_TARGET: 'electron' },
      source: 'entry',
    })

    const fromEnv = resolveDevtoolsLaunch({
      entry: '   ',
      env: { SIYUAN_DEVTOOLS_MCP_ENTRY: 'C:\\environment\\siyuan-devtools-mcp.js' },
      resolvePackage: () => 'C:\\package\\dist\\bin\\siyuan-devtools-mcp.js',
    })
    assert.ok(fromEnv)
    assert.equal(fromEnv.source, 'env')
    assert.deepEqual(fromEnv.args, ['C:\\environment\\siyuan-devtools-mcp.js'])
  })

  it('uses the bundled package entry when no override is configured', () => {
    const installed = resolveDevtoolsLaunch({
      entry: '',
      env: {},
      resolvePackage: () => 'C:\\package\\dist\\bin\\siyuan-devtools-mcp.js',
    })
    assert.ok(installed)
    assert.equal(installed.command, process.execPath)
    assert.equal(installed.source, 'package')
    assert.deepEqual(installed.args, ['C:\\package\\dist\\bin\\siyuan-devtools-mcp.js'])
  })

  it('resolves the bundled siyuan-devtools dependency by default', () => {
    const launch = resolveDevtoolsLaunch({ entry: '', env: {} })
    assert.ok(launch)
    assert.equal(launch.source, 'package')
    assert.equal(launch.command, process.execPath)
    assert.equal(launch.args.length, 1)
    assert.match(launch.args[0], /node_modules[\\/]siyuan-devtools[\\/]dist[\\/]bin[\\/]siyuan-devtools-mcp\.js$/)
    assert.equal(existsSync(launch.args[0]), true)
  })

  it('keeps Electron Node mode explicit when launching from an Electron host', () => {
    const versions = process.versions as Record<string, string | undefined>
    const previous = versions.electron
    Object.defineProperty(versions, 'electron', { value: '44.0.0', configurable: true })
    try {
      const launch = resolveDevtoolsLaunch({
        entry: '',
        env: {},
        resolvePackage: () => 'C:\\package\\dist\\bin\\siyuan-devtools-mcp.js',
      })
      assert.ok(launch)
      assert.deepEqual(launch.env, {
        SIYUAN_DEVTOOLS_TARGET: 'electron',
        ELECTRON_RUN_AS_NODE: '1',
      })
    } finally {
      if (previous === undefined) delete versions.electron
      else Object.defineProperty(versions, 'electron', { value: previous, configurable: true })
    }
  })

  it('returns undefined instead of falling back to npx when the bundled entry is unavailable', () => {
    assert.equal(resolveDevtoolsLaunch({ entry: '', env: {}, resolvePackage: () => undefined }), undefined)
  })
})

describe('developer tools test diagnostics', () => {
  it('attaches a copyable diagnostic log with launch and probe details when probing fails', async () => {
    const host = {
      validate: (input: unknown) => input,
      probe: async () => ({
        ok: false as const,
        stage: 'connect' as const,
        message: 'spawn ENOENT',
        durationMs: 12,
        closeConfirmed: true,
        cleanupError: 'cleanup timed out',
      }),
    } as never
    await assert.rejects(
      testDevtoolsConnection(host, { entry: '' }),
      (error: unknown) => {
        assert.ok(error instanceof SiYuanError)
        assert.equal(error.code, 'devtoolsFailed')
        assert.ok(error.detail !== undefined)
        assert.match(error.detail, /launch\.source: package/)
        assert.match(error.detail, /launch\.command: /)
        assert.match(error.detail, /stage: connect/)
        assert.match(error.detail, /durationMs: 12/)
        assert.match(error.detail, /error: spawn ENOENT/)
        assert.match(error.detail, /cleanupError: cleanup timed out/)
        return true
      },
    )
  })

  it('explains a missing configured entry in the diagnostic log', async () => {
    const host = { validate: (input: unknown) => input, probe: async () => { throw new Error('unused') } } as never
    await assert.rejects(
      testDevtoolsConnection(host, { entry: 'Z:\\missing\\siyuan-devtools-mcp.js' }),
      (error: unknown) => {
        assert.ok(error instanceof SiYuanError)
        assert.equal(error.code, 'invalidEntry')
        assert.match(error.detail ?? '', /entry: Z:\\missing\\siyuan-devtools-mcp\.js/)
        assert.match(error.detail ?? '', /entryExists: false/)
        return true
      },
    )
  })
})