import type { PoolConnection, RowDataPacket } from 'mysql2/promise'

export async function allocateCheckoutId(connection: PoolConnection, kind: string): Promise<number> {
  const [update] = await connection.execute(
    'UPDATE `CHECKOUT_ID_ALLOCATOR` SET LastID = LAST_INSERT_ID(LastID + 1) WHERE IDKind = ?', [kind],
  )
  if ((update as { affectedRows: number }).affectedRows !== 1) throw new Error(`Missing ID allocator: ${kind}`)
  const [[row]] = await connection.query<Array<RowDataPacket & { NewID: number | string }>>('SELECT LAST_INSERT_ID() AS NewID')
  const allocated = Number(row.NewID)
  if (!Number.isSafeInteger(allocated) || allocated < 1 || allocated > 4294967295) throw new Error('Invalid allocated ID')
  return allocated
}
