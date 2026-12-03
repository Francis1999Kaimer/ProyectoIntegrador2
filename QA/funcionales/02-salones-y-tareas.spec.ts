import { expect, test } from '../support/test'
import { claveAleatoria, estado } from '../support/cuentas'
import { boton, captura, entrarComo, proyectoEntrenado } from '../support/app'

// RF04–RF13: salones, alumnos, docentes del salón y tareas con entrega y nota.
test.describe('Salones y tareas', () => {
  test('RF04 el docente crea un salón, crea un alumno en él y agrega a otro docente', async ({ page }, info) => {
    const { cuentas, run } = estado()
    const nombre = `QA salón nuevo ${run}`
    await entrarComo(page, cuentas.docente, '/salones')
    await page.locator('summary', { hasText: 'Crear salón' }).click()
    await page.getByLabel('Nombre', { exact: true }).fill(nombre)
    await page.getByLabel('Nivel').selectOption({ index: 1 })
    await page.locator('form button.primary', { hasText: 'Crear salón' }).click()
    await page.locator('a.project-card', { hasText: nombre }).click()
    await expect(page.getByRole('heading', { name: nombre })).toBeVisible()
    // Pestaña Alumnos: crear un alumno con la autorización del tutor.
    await page.getByRole('tab', { name: 'Alumnos' }).click()
    await page.locator('summary', { hasText: 'Crear alumno en este salón' }).click()
    await page.getByLabel('Usuario').fill(`qa_${run}_nuevo`)
    await page.getByLabel('Nombre visible').fill('Alumno Nuevo QA')
    await page.getByLabel('Contraseña inicial').fill(claveAleatoria())
    await page.getByLabel(/Cuento con la autorización/).check()
    await boton(page, 'Crear alumno').click()
    await expect(page.locator('#room-panel-alumnos .roster-list')).toContainText('Alumno Nuevo QA')
    await captura(page, info, 'salon-alumnos')
    // Pestaña Docentes: agregar a un docente adicional.
    await page.getByRole('tab', { name: 'Docentes' }).click()
    await page.locator('#room-panel-docentes select').selectOption(cuentas.docente2.id)
    await boton(page, 'Agregar docente').click()
    await expect(page.getByText('Docente agregado al salón.')).toBeVisible()
    await expect(page.getByText(`Docentes: ${cuentas.docente.display_name} (responsable), ${cuentas.docente2.display_name}`)).toBeVisible()
    await captura(page, info, 'salon-docentes')
  })

  test('RF08 tarea completa: el docente la crea, el alumno entrega su proyecto y el docente lo califica', async ({ page }, info) => {
    const { cuentas, run, salon } = estado()
    // El alumno tiene un proyecto entrenado en el salón.
    await entrarComo(page, cuentas.alumno)
    const proyecto = await proyectoEntrenado(page, 'images', `QA proyecto para tarea ${run}`, salon.id)
    // El docente crea la tarea (la pestaña Tareas es la primera).
    await entrarComo(page, cuentas.docente, '/salones/' + salon.id)
    await page.locator('summary', { hasText: 'Nueva tarea' }).click()
    await page.getByLabel('Título').fill('QA Clasificador de figuras')
    await page.getByLabel('Descripción', { exact: true }).fill('Entrena un modelo que distinga círculos y cuadrados.')
    await page.getByLabel('Consigna').fill('Sube un dataset con dos categorías, entrena y prueba el modelo.')
    await boton(page, 'Crear tarea').click()
    await page.locator('a.task-card', { hasText: 'QA Clasificador de figuras' }).click()
    await page.waitForURL(/\/tareas\//)
    const tarea = new URL(page.url()).pathname
    // El alumno entrega su proyecto.
    await entrarComo(page, cuentas.alumno, tarea)
    await page.getByLabel('Proyecto a entregar').selectOption(proyecto.id)
    await page.getByLabel('Descripción de la entrega (opcional)').fill('Usé figuras de colores.')
    await boton(page, 'Entregar proyecto').click()
    await expect(page.getByText(/Entregaste/)).toBeVisible()
    // El docente revisa el proyecto (paso 5) y vuelve a la tarea para calificar.
    await entrarComo(page, cuentas.docente, tarea)
    await expect(page.getByText('Por calificar')).toBeVisible()
    await page.getByRole('link', { name: 'Ver proyecto' }).click()
    await page.waitForURL(/\/crear\/evaluar/)
    await page.getByRole('link', { name: 'Volver a la tarea' }).click()
    await page.waitForURL('**' + tarea)
    // El campo se anuncia por el alumno ("Nota de Alumno QA"); la etiqueta visible muestra el rango.
    await page.getByRole('spinbutton', { name: /^Nota de / }).fill('18')
    await boton(page, 'Guardar nota').click()
    await expect(page.getByText('Nota: 18')).toBeVisible()
    await captura(page, info, 'tarea-calificada')
    // El alumno ve su nota.
    await entrarComo(page, cuentas.alumno, tarea)
    await expect(page.getByText(/Nota: 18\s*\/\s*20/)).toBeVisible()
  })
})
