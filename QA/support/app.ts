import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { expect, type Page, type TestInfo } from '@playwright/test'
import type { Cuenta } from './cuentas'
import { API_URL, CAPTURAS, ENCABEZADOS, REPORTES } from './entorno'
import { datasetZip, ejemplo, categorias, titulo, type Tipo } from './datos'

export const TOKEN = 'aiblocks.session.token'

/** Abre la app con la sesión de una cuenta (token emitido por la API real). */
export async function entrarComo(page: Page, cuenta: Cuenta, ruta = '/inicio') {
  await page.goto('/')
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [TOKEN, cuenta.token])
  await page.goto(ruta)
}

/** Llamada a la API con el token de una cuenta. */
export async function api<T = any>(cuenta: Cuenta | null, metodo: string, ruta: string, cuerpo?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(API_URL + ruta, { method: metodo, headers: { ...ENCABEZADOS, ...(cuenta ? { Authorization: 'Bearer ' + cuenta.token } : {}), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
  const texto = await res.text()
  return { status: res.status, body: texto ? JSON.parse(texto) : null }
}

/** Captura de pantalla completa: se adjunta al reporte y se guarda para el informe. */
export async function captura(page: Page, info: TestInfo, nombre: string) {
  fs.mkdirSync(CAPTURAS, { recursive: true })
  const archivo = path.join(CAPTURAS, `${info.project.name}-${nombre}.png`)
  await page.screenshot({ path: archivo, fullPage: true })
  await info.attach(nombre, { path: archivo, contentType: 'image/png' })
}

/** Guarda una métrica en reportes/metricas/<suite>.jsonl para el resumen del informe. */
export function metrica(suite: string, datos: Record<string, unknown>) {
  const dir = path.join(REPORTES, 'metricas')
  fs.mkdirSync(dir, { recursive: true })
  fs.appendFileSync(path.join(dir, suite + '.jsonl'), JSON.stringify({ ...datos, fecha: new Date().toISOString() }) + '\n')
}

export const boton = (page: Page, nombre: string | RegExp) => page.getByRole('button', { name: nombre, exact: typeof nombre === 'string' })

/** Asigna el valor de un control con React (útil para sliders, que no admiten fill). */
export async function asignarValor(page: Page, etiqueta: string, valor: string) {
  await page.getByLabel(etiqueta, { exact: true }).evaluate((el, v) => {
    const proto = Object.getPrototypeOf(el)
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }, valor)
}

// ---------- Flujo del proyecto (pasos 0 a 6) ----------

export async function crearProyecto(page: Page, tipo: Tipo, nombre: string, salonId?: string) {
  await page.goto('/crear')
  await page.locator('button.project-type-option', { hasText: titulo(tipo) }).click()
  await page.getByLabel('Nombre del proyecto').fill(nombre)
  if (salonId) await page.getByLabel('Salón (opcional)').selectOption(salonId)
  await boton(page, /Crear proyecto y siguiente/).click()
  await page.waitForURL(/\/crear\/datos\?project=/)
  return new URL(page.url()).searchParams.get('project')!
}

export async function cargarDataset(page: Page, zip: Buffer, nombre = 'dataset.zip') {
  await page.getByLabel('Dataset ZIP').setInputFiles({ name: nombre, mimeType: 'application/zip', buffer: zip })
  // Al reemplazar un ZIP el botón se llama «Reemplazar dataset».
  await boton(page, /^(Guardar|Reemplazar) dataset$/).click()
  await expect(page.getByText(/ZIP guardado/)).toBeVisible({ timeout: 60_000 })
}

export async function irAlPaso(page: Page, paso: number) {
  await boton(page, `Siguiente · Paso ${paso}`).click()
  const rutas = ['', 'datos', 'preparacion', 'configuracion', 'entrenar', 'evaluar', 'probar']
  await page.waitForURL(new RegExp(`/crear/${rutas[paso]}\\?`))
}

/** Entrena con una CNN pequeña y pocas épocas: rápido y suficiente para datos sintéticos. */
export async function configurarYEntrenar(page: Page, epocas = 6) {
  await asignarValor(page, 'Épocas', String(epocas))
  await page.getByLabel('Tamaño de la CNN').selectOption('small')
  await irAlPaso(page, 4)
  const inicio = Date.now()
  await boton(page, new RegExp(`^Entrenar ${epocas} épocas`)).click()
  await expect(boton(page, 'Siguiente · Paso 5')).toBeEnabled({ timeout: 180_000 })
  return Date.now() - inicio
}

/** Proyecto completo hasta el paso 5: crea, carga el ZIP, prepara, configura y entrena. */
export async function proyectoEntrenado(page: Page, tipo: Tipo, nombre: string, salonId?: string) {
  const id = await crearProyecto(page, tipo, nombre, salonId)
  await cargarDataset(page, await datasetZip(tipo))
  await irAlPaso(page, 2); await irAlPaso(page, 3)
  const ms = await configurarYEntrenar(page)
  await irAlPaso(page, 5)
  return { id, ms }
}

/** Paso 6: sube un ejemplo nuevo y devuelve la predicción mostrada. */
export async function predecir(page: Page, tipo: Tipo, categoria = categorias(tipo)[0]) {
  const modo = tipo === 'sounds' ? 'Subir WAV' : 'Subir imagen'
  // Las pestañas aparecen cuando termina de cargar el modelo.
  const pestaña = page.getByRole('tab', { name: modo })
  await expect(pestaña).toBeVisible({ timeout: 60_000 })
  await pestaña.click()
  const e = ejemplo(tipo, categoria, 987654)
  await page.getByLabel('Archivo de prueba').setInputFiles({ name: e.nombre, mimeType: e.mime, buffer: e.datos })
  const etiqueta = page.locator('.prediction-label strong')
  await expect(etiqueta).toBeVisible({ timeout: 60_000 })
  return (await etiqueta.textContent())!.trim()
}

/** Descarga el modelo del paso 6 y devuelve el contenido del ZIP. */
export async function descargarModelo(page: Page) {
  const [descarga] = await Promise.all([page.waitForEvent('download'), boton(page, /Descargar modelo/).click()])
  const archivo = path.join(REPORTES, 'descargas', descarga.suggestedFilename())
  await descarga.saveAs(archivo)
  return JSZip.loadAsync(fs.readFileSync(archivo))
}
