import fs from 'node:fs'
import path from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from '../support/test'
import { estado, type Cuenta } from '../support/cuentas'
import { REPORTES } from '../support/entorno'
import { boton, captura, entrarComo, metrica } from '../support/app'

// Usabilidad según ISO/IEC 25010: accesibilidad, operabilidad en móvil y con teclado,
// protección frente a errores y reconocibilidad de las pantallas principales.
type Pantalla = { nombre: string; ruta: string; cuenta?: 'alumno' | 'docente' | 'admin' }
const pantallas = (salon: string): Pantalla[] => [
  { nombre: 'landing', ruta: '/' },
  { nombre: 'login', ruta: '/login' },
  { nombre: 'inicio', ruta: '/inicio', cuenta: 'alumno' },
  { nombre: 'proyectos', ruta: '/proyectos', cuenta: 'alumno' },
  { nombre: 'crear-proyecto', ruta: '/crear', cuenta: 'alumno' },
  { nombre: 'salon', ruta: '/salones/' + salon, cuenta: 'docente' },
  { nombre: 'alumnos', ruta: '/alumnos', cuenta: 'admin' },
]
async function abrir(page: Page, p: Pantalla) {
  const { cuentas } = estado()
  if (p.cuenta) await entrarComo(page, cuentas[p.cuenta] as Cuenta, p.ruta)
  else { await page.evaluate(() => sessionStorage.clear()).catch(() => {}); await page.goto(p.ruta) }
  await page.waitForLoadState('networkidle')
}

test.describe('Usabilidad', () => {
  test('US01 accesibilidad WCAG 2.1 A/AA con axe-core: sin problemas críticos', async ({ page }, info) => {
    const { salon } = estado()
    const resumen: Record<string, Record<string, number>> = {}, detalle: unknown[] = []
    for (const p of pantallas(salon.id)) {
      await abrir(page, p)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      resumen[p.nombre] = { critical: 0, serious: 0, moderate: 0, minor: 0 }
      for (const v of r.violations) {
        resumen[p.nombre][v.impact ?? 'minor'] += v.nodes.length
        detalle.push({ pantalla: p.nombre, regla: v.id, impacto: v.impact, nodos: v.nodes.length, ayuda: v.help })
      }
      metrica('usabilidad', { caso: 'US01', pantalla: p.nombre, reglas_aprobadas: r.passes.length, ...resumen[p.nombre] })
    }
    fs.mkdirSync(REPORTES, { recursive: true })
    fs.writeFileSync(path.join(REPORTES, 'axe-detalle.json'), JSON.stringify(detalle, null, 2))
    await info.attach('axe-resumen', { body: JSON.stringify(resumen, null, 2), contentType: 'application/json' })
    for (const [nombre, r] of Object.entries(resumen)) expect(r.critical, `problemas críticos en ${nombre}`).toBe(0)
  })

  test('US02 en un celular (390 px) las pantallas no se desbordan', async ({ page }, info) => {
    const { salon } = estado()
    await page.setViewportSize({ width: 390, height: 844 })
    for (const p of pantallas(salon.id)) {
      await abrir(page, p)
      const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      metrica('usabilidad', { caso: 'US02', pantalla: p.nombre, desborde_px: desborde })
      await captura(page, info, `movil-${p.nombre}`)
      expect(desborde, `desborde horizontal en ${p.nombre}`).toBeLessThanOrEqual(0)
    }
  })

  test('US03 se puede iniciar sesión solo con el teclado y el foco es visible', async ({ page }) => {
    const { cuentas } = estado()
    await page.goto('/login')
    await page.getByLabel('Usuario').focus()
    await page.keyboard.type(cuentas.alumno.username)
    await page.keyboard.press('Tab')
    await page.keyboard.type(cuentas.alumno.password)
    await page.keyboard.press('Tab')
    const foco = await page.evaluate(() => { const el = document.activeElement as HTMLElement; const s = getComputedStyle(el); return { texto: el.textContent?.trim(), outline: s.outlineStyle, ancho: s.outlineWidth } })
    expect(foco.texto).toBe('Ingresar')
    expect(foco.outline).not.toBe('none')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/inicio')
    metrica('usabilidad', { caso: 'US03', foco_visible: `${foco.outline} ${foco.ancho}` })
  })

  test('US04 protección frente a errores: avisos claros y confirmación antes de quitar datos', async ({ page, dialogos }, info) => {
    const { cuentas, salon } = estado()
    // Formulario incompleto: el botón para crear el proyecto queda desactivado.
    await entrarComo(page, cuentas.alumno, '/crear')
    await expect(boton(page, /Crear proyecto y siguiente/)).toBeDisabled()
    // Retirar a un alumno pide confirmación; al cancelar no se borra nada.
    await entrarComo(page, cuentas.docente, '/salones/' + salon.id)
    await page.getByRole('tab', { name: 'Alumnos' }).click()
    const fila = page.locator('#room-panel-alumnos .roster-list li', { hasText: cuentas.alumno2.display_name })
    dialogos.rechazarSiguiente()
    await fila.getByRole('button', { name: 'Retirar matrícula' }).click()
    await page.waitForTimeout(800)
    const mensaje = dialogos.mensajes.at(-1) ?? ''
    const sigue = await fila.count()
    metrica('usabilidad', { caso: 'US04', confirmacion_retirar: mensaje || null, alumno_sigue: sigue > 0 })
    await captura(page, info, 'confirmacion')
    expect(mensaje, 'retirar matrícula debe pedir confirmación').not.toBe('')
    expect(sigue).toBe(1)
  })

  test('US05 eficiencia: de Inicio al paso 1 de un proyecto nuevo en 4 acciones', async ({ page }) => {
    const { cuentas, run } = estado()
    await entrarComo(page, cuentas.alumno)
    const inicio = Date.now()
    let acciones = 0
    await page.getByRole('link', { name: 'Crear proyecto' }).first().click(); acciones++
    await page.locator('button.project-type-option', { hasText: 'Clasificador de imágenes' }).click(); acciones++
    await page.getByLabel('Nombre del proyecto').fill(`QA eficiencia ${run}`); acciones++
    await boton(page, /Crear proyecto y siguiente/).click(); acciones++
    await page.waitForURL(/\/crear\/datos/)
    const ms = Date.now() - inicio
    metrica('usabilidad', { caso: 'US05', acciones, tiempo_ms: ms })
    expect(acciones).toBeLessThanOrEqual(4)
    // Reconocibilidad: el paso y su título se ven y la barra muestra los 7 pasos.
    await expect(page.getByText('PASO 1 · DATOS DE ENTRENAMIENTO')).toBeVisible()
    await expect(page.locator('nav[aria-label="Pasos del proyecto"] li')).toHaveCount(7)
  })
})
