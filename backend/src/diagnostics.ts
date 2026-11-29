const safeCodes = new Set([
  'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR',
  'ER_TABLEACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR',
  'PROTOCOL_SEQUENCE_TIMEOUT', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'HANDSHAKE_SSL_ERROR', 'ERR_TLS_CERT_ALTNAME_INVALID', 'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'ENOENT', 'EACCES',
  'AccessDeniedException', 'ResourceNotFoundException', 'DecryptionFailure',
  'InvalidRequestException', 'ValidationException', 'TimeoutError', 'SyntaxError',
])

export class DatabaseDiagnosticError extends Error {
  constructor(readonly stage: string, readonly code: string, readonly field?: string) {
    super('Catalog operation failed')
  }
}

export function diagnosticCode(error: unknown): string {
  const failure = error as { code?: string; name?: string } | null
  const code = failure?.code ?? failure?.name ?? ''
  return safeCodes.has(code) ? code : 'DATABASE_UNAVAILABLE'
}

export async function databaseStep<T>(stage: string, operation: () => T | Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof DatabaseDiagnosticError) throw error
    throw new DatabaseDiagnosticError(stage, diagnosticCode(error))
  }
}
