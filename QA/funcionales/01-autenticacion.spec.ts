import { expect, test } from '../support/test'
import { estado } from '../support/cuentas'
import { boton, captura } from '../support/app'

// RF01–RF03: acceso por rol, credenciales incorrectas y rutas protegidas.
test.describe('Autenticación y roles', () => {
  test('RF01 cada rol inicia sesión, ve su menú y cierra sesión', async ({ page }, info) => {
    const { cuentas } = estado()
    const casos = [
      { cuenta: cuentas.admin, rol: 'Administrador', menu: ['Salones', 'Alumnos', 'Docentes'] },
      { cuenta: cuentas.docente, rol: 'Docente', menu: ['Salones', 'Alumnos'] },
      { cuenta: cuentas.alumno, rol: 'Alumno', menu: ['Salones'] },
    ]
    for (const { cuenta, rol, menu } of casos) {
      await page.goto('/login')
      await page.getByLabel('Usuario').fill(cuenta.username)
      await page.getByLabel('Contraseña').fill(cuenta.password)
      await boton(page, 'Ingresar').click()
      await page.waitForURL('**/inicio')
      await expect(page.getByText('Hola, ' + cuenta.display_name)).toBeVisible()
      await expect(page.locator('.session-user')).toContainText(rol)
      const nav = page.locator('nav.main-nav')
      for (const item of menu) await expect(nav.getByRole('link', { name: item })).toBeVisible()
      if (rol !== 'Administrador') await expect(nav.getByRole('link', { name: 'Docentes' })).toHaveCount(0)
      if (rol === 'Alumno') await expect(nav.getByRole('link', { name: 'Alumnos' })).toHaveCount(0)
      await captura(page, info, `inicio-${cuenta.role}`)
      await boton(page, /Salir/).click()
      await page.waitForURL(/\/login|\/$/)
    }
  })

  test('RF02 credenciales incorrectas muestran un mensaje genérico', async ({ page }, info) => {
    const { cuentas } = estado()
    await page.goto('/login')
    await page.getByLabel('Usuario').fill(cuentas.alumno.username)
    await page.getByLabel('Contraseña').fill('clave-equivocada-123')
    await boton(page, 'Ingresar').click()
    await expect(page.getByText('Usuario o contraseña incorrectos.')).toBeVisible()
    await expect(page.getByLabel('Contraseña')).toHaveValue('')
    await captura(page, info, 'login-incorrecto')
  })

  test('RF03 una ruta protegida sin sesión lleva al inicio de sesión', async ({ page }) => {
    await page.goto('/proyectos')
    await page.waitForURL('**/login')
    await expect(boton(page, 'Ingresar')).toBeVisible()
  })
})
