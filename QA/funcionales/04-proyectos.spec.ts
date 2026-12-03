import { expect, test } from '../support/test'
import { estado } from '../support/cuentas'
import { TIPOS, datasetZip } from '../support/datos'
import { api, boton, captura, cargarDataset, crearProyecto, descargarModelo, entrarComo, irAlPaso, metrica, predecir, proyectoEntrenado } from '../support/app'

// RF14–RF20: el flujo de 7 pasos de un proyecto.
test.describe('Proyectos: flujo de entrenamiento', () => {
  // Dos tipos representativos: imagen a color (64×64) y sonido (espectrograma).
  for (const { tipo, titulo } of TIPOS.filter(t => t.tipo === 'images' || t.tipo === 'sounds')) {
    test(`RF14 ${titulo}: crea, carga el ZIP, prepara, configura, entrena, evalúa, prueba y descarga`, async ({ page }, info) => {
      const { cuentas, run } = estado()
      await entrarComo(page, cuentas.alumno)
      const { id, ms } = await proyectoEntrenado(page, tipo, `QA ${titulo} ${run}`)
      await expect(page.getByText('Resultados con el conjunto de prueba')).toBeVisible()
      await expect(page.getByText('Matriz de confusión')).toBeVisible()
      await expect(page.getByText('Historial de entrenamientos')).toBeVisible()
      await captura(page, info, `${tipo}-paso5`)
      await irAlPaso(page, 6)
      const prediccion = await predecir(page, tipo)
      await captura(page, info, `${tipo}-paso6`)
      const zip = await descargarModelo(page)
      expect(Object.keys(zip.files).sort()).toEqual(['metadata.json', 'model.json', 'weights.bin'])
      // Resultado guardado en el servidor: el entrenamiento y sus métricas.
      const { body } = await api(cuentas.alumno, 'GET', `/projects/${id}/training`)
      const ultimo = body.runs.at(-1)
      expect(body.runs.length).toBe(1)
      expect(ultimo.metrics.test_accuracy).toBeGreaterThanOrEqual(0)
      metrica('funcionales', { caso: 'RF14', tipo, entrenamiento_ms: ms, accuracy_prueba: ultimo.metrics.test_accuracy, prediccion, backend: ultimo.hardware?.backend ?? null })
    })
  }

  test('RF20 con pocos ejemplos el paso 2 bloquea el entrenamiento hasta reemplazar el ZIP', async ({ page }, info) => {
    const { cuentas, run } = estado()
    await entrarComo(page, cuentas.alumno)
    await crearProyecto(page, 'images', `QA pocos ejemplos ${run}`)
    await cargarDataset(page, await datasetZip('images', 6), 'pocos.zip')
    await irAlPaso(page, 2)
    await expect(page.getByText(/No se puede entrenar todavía/)).toBeVisible()
    await expect(boton(page, 'Siguiente · Paso 3')).toBeDisabled()
    await captura(page, info, 'paso2-bloqueado')
    // Se reemplaza el ZIP desde el paso 2 y el entrenamiento queda habilitado.
    await page.getByRole('link', { name: 'Reemplazar ZIP' }).click()
    await page.waitForURL(/\/crear\/datos\?.*reemplazar=1/)
    await cargarDataset(page, await datasetZip('images', 16), 'completo.zip')
    await irAlPaso(page, 2)
    await expect(page.getByText(/No se puede entrenar todavía/)).toHaveCount(0)
    await expect(boton(page, 'Siguiente · Paso 3')).toBeEnabled()
  })
})
