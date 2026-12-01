import type { PoolConnection, RowDataPacket } from 'mysql2/promise'

type StaffRole = 'Cook' | 'Manager'

export async function demoStaffRole(connection: PoolConnection, subject: string) {
  const [[employee]] = await connection.execute<RowDataPacket[]>(
    'SELECT Position FROM EMPLOYEE WHERE AuthSubjectID = ?', [subject],
  )
  return employee?.Position === 'Cook' || employee?.Position === 'Manager' ? employee.Position as StaffRole : 'Customer only'
}

export async function setDemoStaffRole(connection: PoolConnection, subject: string, role: StaffRole) {
  await connection.beginTransaction()
  try {
    // Serialize ID assignment across concurrent enrollments using an existing row lock.
    const [[lock]] = await connection.query<RowDataPacket[]>(
      "SELECT CatalogKey FROM CATALOG_VERSION WHERE CatalogKey = 'public_catalog' FOR UPDATE",
    )
    if (!lock) throw new Error('Enrollment lock unavailable')
    const [[employee]] = await connection.execute<RowDataPacket[]>(
      'SELECT EmployeeID FROM EMPLOYEE WHERE AuthSubjectID = ? FOR UPDATE', [subject],
    )
    if (employee) {
      await connection.execute('UPDATE EMPLOYEE SET Position = ? WHERE EmployeeID = ?', [role, employee.EmployeeID])
    } else {
      const [[sequence]] = await connection.query<RowDataPacket[]>('SELECT COALESCE(MAX(EmployeeID), 0) + 1 AS nextId FROM EMPLOYEE')
      const id = Number(sequence.nextId)
      if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new Error('Invalid employee ID')
      const [[profile]] = await connection.execute<RowDataPacket[]>(
        'SELECT LEFT(FName, 25) AS firstName, LEFT(LName, 25) AS lastName FROM CUSTOMER WHERE AuthSubjectID = ?', [subject],
      )
      await connection.execute(
        'INSERT INTO EMPLOYEE (EmployeeID, FName, LName, Email, Position, AuthSubjectID) VALUES (?,?,?,?,?,?)',
        [id, profile?.firstName || 'Demo', profile?.lastName || 'Staff', `${id.toString(36)}@d.test`, role, subject],
      )
    }
    await connection.commit()
    return role
  } catch (error) {
    await connection.rollback()
    throw error
  }
}
