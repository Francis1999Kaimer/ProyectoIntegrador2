import { expect, test } from '../support/test'
import { estado } from '../support/cuentas'
import { boton, captura, crearProyecto } from '../support/app'

// IT05: compatibilidad y coexistencia. El mismo recorrido en Chrome, Edge y Firefox.
test('IT05 inicia sesión, crea un proyecto y abre el paso 1', async ({ page, browserName }, info) => {
  const { cuentas, run } = estado()
  await page.goto('/login')
  await page.getByLabel('Usuario').fill(cuentas.alumno2.username)
  await page.getByLabel('Contraseña').fill(cuentas.alumno2.password)
  await boton(page, 'Ingresar').click()
  await page.waitForURL('**/inicio')
  await crearProyecto(page, 'images', `QA ${info.project.name} ${run}`)
  await expect(page.getByText('PASO 1 · DATOS DE ENTRENAMIENTO')).toBeVisible()
  await expect(page.getByLabel('Dataset ZIP')).toBeAttached()
  // TensorFlow.js elige el backend disponible en cada navegador.
  const tf = await page.evaluate(() => (window as any).tf?.getBackend?.() ?? null)
  info.annotations.push({ type: 'navegador', description: `${browserName} · TensorFlow.js: ${tf ?? 'se carga al entrenar'}` })
  await captura(page, info, 'paso1')
})
