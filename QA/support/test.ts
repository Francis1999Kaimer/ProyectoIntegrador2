import { test as base, expect } from '@playwright/test'

/**
 * `test` de Playwright con los cuadros de confirmación de la app aceptados (como haría el
 * usuario). Una prueba puede pedir cancelar el siguiente con `dialogos.rechazarSiguiente()`.
 */
export const test = base.extend<{ dialogos: { rechazarSiguiente: () => void; mensajes: string[] } }>({
  dialogos: [async ({ page }, use) => {
    let rechazar = false
    const mensajes: string[] = []
    page.on('dialog', dialogo => {
      mensajes.push(dialogo.message())
      if (rechazar) { rechazar = false; void dialogo.dismiss() } else void dialogo.accept()
    })
    await use({ rechazarSiguiente: () => { rechazar = true }, mensajes })
  }, { auto: true }],
})
export { expect }
