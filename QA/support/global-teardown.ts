import fs from 'node:fs'
import { limpiar, prisma } from './cuentas'
import { ESTADO } from './entorno'

export default async function globalTeardown() {
  if (process.env.QA_CONSERVAR === '1') return // para revisar los datos a mano
  const db = prisma()
  try { await limpiar(db) } finally { await db.$disconnect() }
  fs.rmSync(ESTADO, { recursive: true, force: true })
}
