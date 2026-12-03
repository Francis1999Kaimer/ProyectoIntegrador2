import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { API_URL, ENCABEZADOS, ESTADO, delBackend, variablesBackend } from './entorno'

export type Rol = 'admin' | 'teacher' | 'student'
export type Cuenta = { id: string; username: string; password: string; role: Rol; display_name: string; token: string }
export type Estado = {
  run: string
  cuentas: { admin: Cuenta; docente: Cuenta; docente2: Cuenta; alumno: Cuenta; alumno2: Cuenta }
  salon: { id: string; name: string }
}

/** Todo lo que crean las pruebas lleva este prefijo, así la limpieza nunca toca datos reales. */
export const PREFIJO = 'qa_'
const ARCHIVO = path.join(ESTADO, 'estado.json')

export function prisma() {
  variablesBackend()
  const { PrismaClient } = delBackend('@prisma/client')
  return new PrismaClient()
}
export const claveAleatoria = () => 'Qa-' + crypto.randomBytes(15).toString('base64url')

export async function iniciarSesion(username: string, password: string): Promise<string> {
  // El login admite 10 intentos por minuto: ante un 429 se espera lo que indique la API.
  for (let intento = 0; intento < 8; intento++) {
    const res = await fetch(API_URL + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...ENCABEZADOS }, body: JSON.stringify({ username, password }) })
    if (res.ok) return (await res.json()).access_token
    if (res.status !== 429) throw new Error(`No se pudo iniciar sesión como ${username}: HTTP ${res.status}`)
    const segundos = Number(res.headers.get('retry-after')) || 10
    await new Promise(r => setTimeout(r, (segundos + 1) * 1000))
  }
  throw new Error(`No se pudo iniciar sesión como ${username}: límite de intentos`)
}

/**
 * Crea las cuentas de la corrida directamente en la base (contraseñas aleatorias que solo
 * quedan en .estado/, fuera de git) y un salón con dos alumnos matriculados.
 */
export async function crearEstado(): Promise<Estado> {
  const db = prisma(), bcrypt = delBackend('bcryptjs')
  try {
    await limpiar(db)
    const run = Date.now().toString(36)
    const nueva = async (clave: string, role: Rol, display_name: string) => {
      const password = claveAleatoria(), id = crypto.randomUUID(), username = `${PREFIJO}${run}_${clave}`
      await db.users.create({ data: { id, username, display_name, role, status: 'active', must_change_password: false, password_hash: await bcrypt.hash(password, 12) } })
      if (role === 'student') await db.guardian_consents.create({ data: { id: crypto.randomUUID(), student_id: id, guardian_name: 'Prueba automatizada', consent_version: 'qa', consented_at: new Date() } })
      return { id, username, password, role, display_name, token: '' }
    }
    const cuentas = {
      admin: await nueva('admin', 'admin', 'Admin QA'),
      docente: await nueva('docente', 'teacher', 'Docente QA'),
      docente2: await nueva('docente2', 'teacher', 'Docente QA 2'),
      alumno: await nueva('alumno', 'student', 'Alumno QA'),
      alumno2: await nueva('alumno2', 'student', 'Alumna QA 2'),
    }
    const level = await db.levels.findFirst({ orderBy: { id: 'asc' } })
    if (!level) throw new Error('La base no tiene niveles: arranca el backend una vez para crear el catálogo.')
    const salon = { id: crypto.randomUUID(), name: `Salón QA ${run}` }
    await db.classrooms.create({ data: { ...salon, teacher_id: cuentas.docente.id, level_id: level.id, academic_year: new Date().getFullYear(), course_start_date: new Date() } })
    for (const alumno of [cuentas.alumno, cuentas.alumno2]) await db.classroom_enrollments.create({ data: { classroom_id: salon.id, student_id: alumno.id } })
    // Un inicio de sesión por cuenta: el límite del login es de 10 intentos por minuto.
    for (const cuenta of Object.values(cuentas)) cuenta.token = await iniciarSesion(cuenta.username, cuenta.password)
    const estado = { run, cuentas, salon }
    fs.mkdirSync(ESTADO, { recursive: true })
    fs.writeFileSync(ARCHIVO, JSON.stringify(estado, null, 2))
    return estado
  } finally { await db.$disconnect() }
}

export function estado(): Estado { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) }

/** Borra todo lo creado por las pruebas (usuarios qa_ y lo que depende de ellos). */
export async function limpiar(db = prisma()) {
  const users = await db.users.findMany({ where: { username: { startsWith: PREFIJO } }, select: { id: true } })
  const ids = users.map((u: { id: string }) => u.id)
  if (!ids.length) return 0
  const rooms = (await db.classrooms.findMany({ where: { teacher_id: { in: ids } }, select: { id: true } })).map((r: { id: string }) => r.id)
  const projects = (await db.projects.findMany({ where: { owner_id: { in: ids } }, select: { id: true } })).map((p: { id: string }) => p.id)
  await db.assignment_submissions.deleteMany({ where: { OR: [{ student_id: { in: ids } }, { project_id: { in: projects } }] } })
  await db.assignments.deleteMany({ where: { OR: [{ created_by: { in: ids } }, { classroom_id: { in: rooms } }] } })
  await db.classroom_teachers.deleteMany({ where: { teacher_id: { in: ids } } })
  await db.projects.deleteMany({ where: { id: { in: projects } } })
  await db.classrooms.deleteMany({ where: { id: { in: rooms } } })
  await db.classroom_enrollments.deleteMany({ where: { student_id: { in: ids } } })
  await db.guardian_consents.deleteMany({ where: { student_id: { in: ids } } })
  await db.users.deleteMany({ where: { id: { in: ids } } })
  return ids.length
}
