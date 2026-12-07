import { mkdir } from 'node:fs/promises'
import { build } from 'esbuild'

await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['src/lambda.ts'],
  outfile: 'dist/lambda.cjs',
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  bundle: true,
})
await build({
  entryPoints: ['src/operations-lambda.ts'],
  outfile: 'dist/operations-lambda.cjs',
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  bundle: true,
})
await build({
  external:['sharp'],
  entryPoints: ['src/checkout-lambda.ts'],
  outfile: 'dist/checkout-lambda.cjs',
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  bundle: true,
})

await build({
  entryPoints: ['src/accounts-lambda.ts'],
  outfile: 'dist/accounts-lambda.cjs',
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  bundle: true,
})
