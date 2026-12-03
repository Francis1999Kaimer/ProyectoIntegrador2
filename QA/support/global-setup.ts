import fs from 'node:fs'
import { crearEstado } from './cuentas'
import { API_URL, BASE_URL, ENCABEZADOS, REPORTES } from './entorno'

export default async function globalSetup() {
  // El sistema debe estar arriba: frontend y API (con su base de datos).
  for (const [nombre, url] of [['Frontend', BASE_URL + '/'], ['API', API_URL + '/health']]) {
    const res = await fetch(url, { headers: ENCABEZADOS }).catch(() => null)
    if (!res?.ok) throw new Error(`${nombre} no responde en ${url}. Inicia el sistema antes de las pruebas.`)
  }
  fs.rmSync(REPORTES + '/metricas', { recursive: true, force: true })
  await crearEstado()
}
