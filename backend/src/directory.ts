import { CognitoIdentityProviderClient, paginateListUsers } from '@aws-sdk/client-cognito-identity-provider'

const client = new CognitoIdentityProviderClient({})

export async function registrations(subject?: string) {
  const UserPoolId = process.env.COGNITO_USER_POOL_ID
  if (!UserPoolId) throw new Error('Missing registration directory configuration')
  const users = []
  for await (const page of paginateListUsers({ client }, {
    UserPoolId, Filter: subject ? `sub = "${subject}"` : undefined,
  })) {
    for (const user of page.Users ?? []) {
      const attr = (name: string) => user.Attributes?.find(a => a.Name === name)?.Value
      const id = attr('sub')
      if (!id) continue
      const email = attr('email') ?? ''
      const status = !user.Enabled ? 'Disabled' : user.UserStatus !== 'CONFIRMED' ? 'Pending confirmation'
        : !email || attr('email_verified') !== 'true' ? 'Email unverified' : 'Active'
      users.push({ id, email, status })
    }
  }
  return users
}
