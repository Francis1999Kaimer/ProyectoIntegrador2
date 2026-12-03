import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { expect, test } from '../support/test'
import { estado, prisma } from '../support/cuentas'
import { datasetZip } from '../support/datos'
import { API_URL, REPORTES, delFrontend } from '../support/entorno'
import { api, entrarComo, metrica, proyectoEntrenado } from '../support/app'

const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex')

// IT01–IT04: la API con MySQL, el ZIP del dataset, el modelo con TensorFlow.js y la carga.
test.describe('Integración con servicios externos', () => {
  test('IT01 lo que se guarda por la API queda en MySQL y las migraciones están aplicadas', async () => {
    const { cuentas, run } = estado()
    const db = prisma()
    try {
      const level = await db.levels.findFirst({ orderBy: { id: 'asc' } })
      const creado = await api(cuentas.docente, 'POST', '/classrooms', { name: `QA API ${run}`, level_id: level.id, academic_year: 2026, course_start_date: '2026-11-06' })
      expect(creado.status).toBe(201)
      const fila = await db.classrooms.findUnique({ where: { id: creado.body.id } })
      expect(fila).toMatchObject({ name: `QA API ${run}`, teacher_id: cuentas.docente.id, status: 'active' })
      // Un nivel inexistente lo rechaza la API y no llega a la base.
      const malo = await api(cuentas.docente, 'POST', '/classrooms', { name: `QA API malo ${run}`, level_id: 9999, academic_year: 2026, course_start_date: '2026-11-06' })
      expect(malo.status).toBeGreaterThanOrEqual(400)
      expect(await db.classrooms.count({ where: { name: `QA API malo ${run}` } })).toBe(0)
      // Las contraseñas se guardan con bcrypt, nunca en texto plano.
      const usuario = await db.users.findUnique({ where: { id: cuentas.alumno.id } })
      expect(usuario.password_hash).toMatch(/^\$2[aby]\$12\$/)
      expect(usuario.password_hash).not.toContain(cuentas.alumno.password)
      // Todas las migraciones de Prisma están aplicadas.
      const migraciones: { migration_name: string; finished_at: Date | null }[] = await db.$queryRawUnsafe('SELECT migration_name, finished_at FROM _prisma_migrations')
      expect(migraciones.length).toBeGreaterThanOrEqual(5)
      expect(migraciones.every(m => m.finished_at)).toBe(true)
      metrica('integracion', { caso: 'IT01', migraciones: migraciones.length })
    } finally { await db.$disconnect() }
  })

  test('IT02 el ZIP del dataset se guarda y se descarga sin cambios; un ZIP dañado se rechaza', async () => {
    const { cuentas, run } = estado()
    // La API exige un request_id para que un reintento no cree el proyecto dos veces.
    const proyecto = await api(cuentas.alumno2, 'POST', '/projects/draft', { request_id: crypto.randomUUID(), title: `QA ZIP ${run}`, project_type: 'image_classification' })
    expect(proyecto.status).toBe(201)
    const zip = await datasetZip('images', 12)
    const subida = await api(cuentas.alumno2, 'POST', `/projects/${proyecto.body.id}/dataset`, { file_name: 'figuras.zip', content_type: 'application/zip', archive_base64: zip.toString('base64'), labels: ['circulo', 'cuadrado'], samples: 24 })
    expect(subida.status).toBe(201)
    const res = await fetch(`${API_URL}/projects/${proyecto.body.id}/dataset/file`, { headers: { Authorization: 'Bearer ' + cuentas.alumno2.token } })
    expect(sha(Buffer.from(await res.arrayBuffer()))).toBe(sha(zip))
    const dañado = await api(cuentas.alumno2, 'POST', `/projects/${proyecto.body.id}/dataset`, { file_name: 'malo.zip', content_type: 'application/zip', archive_base64: Buffer.from('no es un zip').toString('base64'), labels: ['a', 'b'], samples: 4 })
    expect(dañado.status).toBe(400)
  })

  test('IT03 el modelo exportado se carga con TensorFlow.js fuera de la aplicación', async ({ page }) => {
    const { cuentas, run } = estado()
    await entrarComo(page, cuentas.alumno2)
    const { id } = await proyectoEntrenado(page, 'images', `QA modelo ${run}`)
    const res = await fetch(`${API_URL}/projects/${id}/training/model-file`, { headers: { Authorization: 'Bearer ' + cuentas.alumno2.token } })
    expect(res.status).toBe(200)
    const zip = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()))
    const modelo = JSON.parse(await zip.file('model.json')!.async('string'))
    const meta = JSON.parse(await zip.file('metadata.json')!.async('string'))
    const pesos = await zip.file('weights.bin')!.async('arraybuffer')
    // TensorFlow.js (paquete oficial) en Node, sin código de la app.
    const tf = delFrontend('@tensorflow/tfjs')
    const cargado = await tf.loadLayersModel(tf.io.fromMemory({ modelTopology: modelo.modelTopology, weightSpecs: modelo.weightsManifest.flatMap((g: any) => g.weights), weightData: pesos }))
    const [, h, w, c] = cargado.inputs[0].shape
    const salida = cargado.predict(tf.zeros([1, h, w, c])).dataSync()
    expect(salida.length).toBe(meta.labels.length)
    expect([...salida].reduce((a: number, b: number) => a + b, 0)).toBeCloseTo(1, 4)
    metrica('integracion', { caso: 'IT03', entrada: [h, w, c], categorias: meta.labels })
  })

  test('IT04 carga: 20 usuarios simultáneos con k6 (latencia y errores de la API)', async () => {
    test.skip(spawnSync('k6', ['version']).status !== 0, 'k6 no está instalado en este equipo')
    const { cuentas } = estado()
    const resumen = path.join(REPORTES, 'k6-resumen.json')
    const k6 = spawnSync('k6', ['run', '--quiet', '--summary-export', resumen, path.join(__dirname, '..', 'carga', 'carga.js')], {
      env: { ...process.env, API_URL, TOKEN: cuentas.alumno.token }, encoding: 'utf8',
    })
    fs.writeFileSync(path.join(REPORTES, 'k6-salida.txt'), k6.stdout + k6.stderr)
    const m = JSON.parse(fs.readFileSync(resumen, 'utf8')).metrics
    const datos = { caso: 'IT04', peticiones: m.http_reqs.count, p95_ms: m.http_req_duration['p(95)'], promedio_ms: m.http_req_duration.avg, errores: m.http_req_failed.value }
    metrica('integracion', datos)
    expect(k6.status, k6.stderr).toBe(0) // los umbrales de carga.js se cumplieron
  })
})
