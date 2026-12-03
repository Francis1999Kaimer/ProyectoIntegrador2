import path from 'node:path'

/** Rutas y direcciones de las pruebas. Por defecto apuntan al sistema local. */
export const RAIZ = path.resolve(__dirname, '..', '..')
export const BACKEND = path.join(RAIZ, 'Backend')
export const FRONTEND = path.join(RAIZ, 'Frontend')
export const ESTADO = path.join(__dirname, '..', '.estado')
export const REPORTES = path.join(__dirname, '..', 'reportes')
export const CAPTURAS = path.join(REPORTES, 'capturas')

export const BASE_URL = (process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '')
/** true cuando la app se prueba por su URL pública (no localhost). */
export const PUBLICADO = !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE_URL)
// Publicada, la API se atiende en el mismo dominio bajo /api.
export const API_URL = (process.env.E2E_API_URL ?? (PUBLICADO ? BASE_URL + '/api' : 'http://127.0.0.1:3000')).replace(/\/$/, '')
/** Encabezados para la URL pública (evita la página de aviso del túnel). */
export const ENCABEZADOS: Record<string, string> = PUBLICADO ? { 'ngrok-skip-browser-warning': '1' } : {}

/** Módulos del backend (Prisma, bcrypt, dotenv) sin duplicarlos en este paquete. */
export const delBackend = <T = any>(modulo: string): T => require(path.join(BACKEND, 'node_modules', modulo))
export const delFrontend = <T = any>(modulo: string): T => require(path.join(FRONTEND, 'node_modules', modulo))

let cargado = false
/** Carga Backend/.env (DATABASE_URL) si existe; en CI las variables ya vienen definidas. */
export function variablesBackend() {
  if (!cargado) { delBackend('dotenv').config({ path: path.join(BACKEND, '.env'), quiet: true }); cargado = true }
}
