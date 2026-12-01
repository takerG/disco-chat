import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))

await build({
  entryPoints: ['src/adapters/dsh/index.ts'],
  outfile: 'dist/adapters/dsh/index.js',
  bundle: true,
  packages: 'external',
  format: 'esm',
  platform: 'node',
  target: 'node24',
})
await build({
  entryPoints: ['src/renderer/index.ts'],
  outfile: 'dist/client.js',
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  external: ['react', 'react/*', '@deepseek-ai/*'],
  loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl' },
  banner: { js: `window.__ModuleLoader__.load({id:${JSON.stringify(manifest.name)},factory(require){const module={exports:{}};const exports=module.exports;` },
  footer: { js: 'return module.exports;}});' },
})
