import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { zipSync } from 'fflate'

const require=createRequire(import.meta.url)
const sharpVersion=require('sharp').versions.sharp
if(!process.env.npm_execpath)throw new Error('Run packaging through npm run package:checkout')
execFileSync(process.execPath,[process.env.npm_execpath,'install','--prefix','dist/linux-runtime','--os=linux','--cpu=x64','--libc=glibc','sharp@'+sharpVersion,'--no-audit','--no-fund'],{stdio:'inherit'})
const ca = await readFile('certs/global-bundle.pem')
const handler = await readFile('dist/checkout-lambda.cjs')
const files = { 'checkout-lambda.cjs': handler, 'certs/global-bundle.pem': ca }
async function collect(dir, prefix) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.bin') continue
    const path = dir + '/' + entry.name,
      key = prefix + '/' + entry.name
    if (entry.isDirectory()) await collect(path, key)
    else if (entry.isFile()) files[key] = await readFile(path)
  }
}
await collect('dist/linux-runtime/node_modules', 'node_modules')
await writeFile('dist/burgerlab-checkout-api.zip', zipSync(files))
console.log('Created backend/dist/burgerlab-checkout-api.zip.')
await writeFile('dist/burgerlab-accounts-api.zip', zipSync({
  'accounts-lambda.cjs': await readFile('dist/accounts-lambda.cjs'),
}))
