import { readFile, writeFile } from 'node:fs/promises'
import { zipSync } from 'fflate'

const ca = await readFile('certs/global-bundle.pem')
const handler = await readFile('dist/operations-lambda.cjs')
await writeFile('dist/burgerlab-operations-api.zip', zipSync({
  'operations-lambda.cjs': handler,
  'certs/global-bundle.pem': ca,
}))
console.log('Created backend/dist/burgerlab-operations-api.zip with the operations handler and RDS CA bundle.')
