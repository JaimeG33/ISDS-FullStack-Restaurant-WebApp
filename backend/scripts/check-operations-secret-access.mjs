// Verifies local AWS-profile access and secret shape without printing credential values.
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'

const region = 'us-east-2'
const profile = process.env.AWS_PROFILE || 'isds454_burgerlab'
process.env.AWS_PROFILE = profile
const secretId = 'burgerlab/account-operations'
const secrets = new SecretsManagerClient({ region })

try {
  const result = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }))
  if (typeof result.SecretString !== 'string') throw new Error('INVALID_SECRET')
  const value = JSON.parse(result.SecretString)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_SECRET')
  const valid = value.host === 'isds454-burgerlab-db.c1ymsmsy6iw2.us-east-2.rds.amazonaws.com'
    && Number(value.port ?? 3306) === 3306
    && typeof value.dbname === 'string' && value.dbname === 'TheBurgerLab'
    && value.username === 'burgerlab_account_ops'
    && typeof value.password === 'string' && value.password.length > 0
  if (!valid) throw new Error('INVALID_SECRET_SHAPE')
  console.log(JSON.stringify({ secretId, readable: true, configurationValid: true, username: value.username }))
} catch (error) {
  console.error(JSON.stringify({ secretId, readable: false, code: error?.code ?? error?.name ?? 'SECRET_CHECK_FAILED' }))
  process.exitCode = 1
} finally {
  secrets.destroy()
}
