import { readFile, writeFile } from 'node:fs/promises'
import { zipSync } from 'fflate'

const ca = await readFile('certs/global-bundle.pem')
const handler = await readFile('dist/checkout-lambda.cjs')
await writeFile('dist/burgerlab-checkout-api.zip', zipSync({ 'checkout-lambda.cjs': handler, 'certs/global-bundle.pem': ca }))
console.log('Created backend/dist/burgerlab-checkout-api.zip.')
