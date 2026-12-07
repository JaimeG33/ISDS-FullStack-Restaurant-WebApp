import { CognitoIdentityProviderClient, paginateListUsers } from '@aws-sdk/client-cognito-identity-provider'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { ManagerConflict, ManagerInputError } from './manager-inventory.js'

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

export async function listAccounts(connection: PoolConnection, directory = registrations) {
  const users = await directory()
  const [profiles] = await connection.query<RowDataPacket[]>(
    'SELECT AuthSubjectID, FName, LName FROM CUSTOMER WHERE AuthSubjectID IS NOT NULL',
  )
  const [employees] = await connection.query<RowDataPacket[]>(
    'SELECT AuthSubjectID, FName, LName, Position FROM EMPLOYEE WHERE AuthSubjectID IS NOT NULL',
  )
  const names = new Map(profiles.map(p => [p.AuthSubjectID, p]))
  const staff = new Map(employees.map(e => [e.AuthSubjectID, e]))
  const accounts = users.map(user => {
    const employee = staff.get(user.id)
    const profile = names.get(user.id) ?? employee
    return { ...user, name: profile ? [profile.FName, profile.LName].filter(Boolean).join(' ') : '',
      role: employee?.Position ?? 'Customer' }
  })
  return { accounts: accounts.sort((a,b) => a.email.localeCompare(b.email)) }
}

export async function grantAccess(connection: PoolConnection, actor: string, input: Record<string, unknown>, directory = registrations) {
  const { id, email, role } = input
  if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id) || id === actor ||
      (role !== 'Cook' && role !== 'Manager')) throw new ManagerInputError('Choose another account and a valid staff role.')
  const users = await directory(id)
  if (users.length !== 1 || users[0].id !== id || users[0].email !== email || users[0].status !== 'Active')
    throw new ManagerConflict('Account unavailable or changed. Refresh Accounts and try again.')

  await connection.beginTransaction()
  try {
    // Serialize employee ID allocation and check current access before applying a grant.
    const [[lock]] = await connection.query<RowDataPacket[]>(
      "SELECT CatalogKey FROM CATALOG_VERSION WHERE CatalogKey = 'public_catalog' FOR UPDATE",
    )
    if (!lock) throw new Error('Enrollment lock unavailable')
    const [[manager]] = await connection.execute<RowDataPacket[]>(
      'SELECT Position FROM EMPLOYEE WHERE BINARY AuthSubjectID = ? FOR UPDATE', [actor],
    )
    if (manager?.Position !== 'Manager') throw new ManagerConflict('Manager access changed. Sign in again.')
    const [[employee]] = await connection.execute<RowDataPacket[]>(
      'SELECT EmployeeID, Position FROM EMPLOYEE WHERE AuthSubjectID = ? FOR UPDATE', [id],
    )
    if (employee) {
      if (employee.Position !== 'Cook' || role !== 'Manager')
        throw new ManagerConflict('This account already has staff access. Refresh Accounts.')
      await connection.execute('UPDATE EMPLOYEE SET Position = ? WHERE EmployeeID = ?', [role, employee.EmployeeID])
    } else {
      const [[sequence]] = await connection.query<RowDataPacket[]>('SELECT COALESCE(MAX(EmployeeID), 0) + 1 AS nextId FROM EMPLOYEE')
      const next = Number(sequence.nextId)
      if (!Number.isSafeInteger(next) || next < 1 || next > 2147483647) throw new Error('Invalid employee ID')
      const [[profile]] = await connection.execute<RowDataPacket[]>(
        'SELECT LEFT(FName, 25) AS firstName, LEFT(LName, 25) AS lastName FROM CUSTOMER WHERE AuthSubjectID = ?', [id],
      )
      // Keep the legacy short employee email placeholder. Cognito owns the login address.
      await connection.execute(
        'INSERT INTO EMPLOYEE (EmployeeID, FName, LName, Email, Position, AuthSubjectID) VALUES (?,?,?,?,?,?)',
        [next, profile?.firstName || 'Staff', profile?.lastName || String(next), `${next.toString(36)}@d.test`, role, id],
      )
    }
    await connection.commit()
    return { role }
  } catch (error) {
    await connection.rollback()
    throw error
  }
}
