import { describe, it } from 'vitest'
import assert from 'node:assert/strict'
import { resolveDevtoolsLaunch } from '../src/devtools.ts'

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
    })

    const fromEnv = resolveDevtoolsLaunch({
      entry: '   ',
      env: { SIYUAN_DEVTOOLS_MCP_ENTRY: 'C:\\environment\\siyuan-devtools-mcp.js' },
      resolvePackage: () => 'C:\\package\\dist\\bin\\siyuan-devtools-mcp.js',
    })
    assert.deepEqual(fromEnv.args, ['C:\\environment\\siyuan-devtools-mcp.js'])
  })

  it('uses an installed package entry before falling back to npx', () => {
    const installed = resolveDevtoolsLaunch({
      entry: '',
      env: {},
      resolvePackage: () => 'C:\\package\\dist\\bin\\siyuan-devtools-mcp.js',
    })
    assert.equal(installed.command, process.execPath)
    assert.deepEqual(installed.args, ['C:\\package\\dist\\bin\\siyuan-devtools-mcp.js'])
  })

  it('falls back to npx with the package bin when no entry is available', () => {
    const win = resolveDevtoolsLaunch({ entry: '', env: {}, platform: 'win32', resolvePackage: () => undefined })
    assert.deepEqual(win, {
      command: 'npx.cmd',
      args: ['-y', '-p', 'siyuan-devtools@latest', 'siyuan-devtools-mcp'],
      env: { SIYUAN_DEVTOOLS_TARGET: 'electron' },
    })

    const posix = resolveDevtoolsLaunch({ entry: '', env: {}, platform: 'linux', resolvePackage: () => undefined })
    assert.equal(posix.command, 'npx')
  })
})