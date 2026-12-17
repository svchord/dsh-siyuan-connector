import { defineConfig } from 'tsdown'

/**
 * Builds the SiYuan plugin:
 * - `lib/index.js`: Host half, ESM for Node with official `@deepseek-ai/*` packages left external.
 * - `lib/client.js`: browser half, CJS wrapped in DSH's `window.__ModuleLoader__.load` envelope so
 *   `react`, `react/jsx-runtime`, and `@deepseek-ai/dsh-client-ui-primitives/client` resolve from the shared
 *   module table.
 */
export default defineConfig([
  {
    name: 'dsh-siyuan-connector:host',
    entry: { index: 'src/index.ts' },
    format: 'esm',
    platform: 'node',
    target: 'node22',
    outDir: 'lib',
    fixedExtension: false,
    dts: false,
    sourcemap: true,
    deps: {
      neverBundle: [/^@deepseek-ai\//],
    },
    clean: true,
    report: false,
  },
  {
    name: 'dsh-siyuan-connector:client',
    entry: { client: 'src/client/index.tsx' },
    format: 'cjs',
    platform: 'browser',
    inputOptions: { platform: 'browser' },
    target: 'es2022',
    tsconfig: 'tsconfig.client.json',
    outDir: 'lib',
    fixedExtension: false,
    outExtensions: () => ({ js: '.js' }),
    dts: false,
    sourcemap: true,
    deps: {
      neverBundle: [
        'react',
        'react/jsx-runtime',
        'react-dom',
        '@deepseek-ai/dsh-client-ui-primitives/client',
      ],
    },
    banner: `window.__ModuleLoader__.load({
  id: "dsh-siyuan-connector",
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;`,
    footer: `    return module.exports;
  }
});`,
    clean: false,
    report: false,
  },
])