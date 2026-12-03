import zlib from 'node:zlib'
import JSZip from 'jszip'

/**
 * Datasets sintéticos para las pruebas: imágenes PNG y audios WAV generados por código, con
 * una carpeta por categoría (el formato que pide el paso 1). No usan datos personales.
 */
export type Tipo = 'characters' | 'images' | 'sounds' | 'hands' | 'postures' | 'drawings'
export const TIPOS: { tipo: Tipo; titulo: string; entrada: 'gray28' | 'rgb64' | 'spec64' }[] = [
  { tipo: 'characters', titulo: 'Reconocedor de caracteres', entrada: 'gray28' },
  { tipo: 'images', titulo: 'Clasificador de imágenes', entrada: 'rgb64' },
  { tipo: 'sounds', titulo: 'Reconocedor de sonidos cortos', entrada: 'spec64' },
  { tipo: 'hands', titulo: 'Clasificador de gestos de la mano', entrada: 'rgb64' },
  { tipo: 'postures', titulo: 'Clasificador de posturas corporales', entrada: 'rgb64' },
  { tipo: 'drawings', titulo: 'Clasificador de dibujos simples', entrada: 'gray28' },
]
export const titulo = (tipo: Tipo) => TIPOS.find(t => t.tipo === tipo)!.titulo
const entrada = (tipo: Tipo) => TIPOS.find(t => t.tipo === tipo)!.entrada

// Generador pseudoaleatorio con semilla: los datasets son siempre iguales.
function azar(semilla: number) {
  let a = semilla >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

function png(ancho: number, alto: number, pixel: (x: number, y: number) => [number, number, number]) {
  const filas = Buffer.alloc((ancho * 3 + 1) * alto)
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const [r, g, b] = pixel(x, y), i = y * (ancho * 3 + 1) + 1 + x * 3
    filas[i] = r; filas[i + 1] = g; filas[i + 2] = b
  }
  const bloque = (tipo: string, datos: Buffer) => {
    const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length)
    const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]), crc = Buffer.alloc(4)
    crc.writeUInt32BE(zlib.crc32(cuerpo) >>> 0)
    return Buffer.concat([largo, cuerpo, crc])
  }
  const cabecera = Buffer.alloc(13)
  cabecera.writeUInt32BE(ancho, 0); cabecera.writeUInt32BE(alto, 4); cabecera[8] = 8; cabecera[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloque('IHDR', cabecera), bloque('IDAT', zlib.deflateSync(filas)), bloque('IEND', Buffer.alloc(0))])
}

function wav(frecuencia: number, r: () => number) {
  const muestras = 16000, datos = Buffer.alloc(muestras * 2), volumen = 0.4 + r() * 0.5, inicio = Math.floor(r() * 3000)
  for (let i = 0; i < muestras; i++) {
    const activo = i >= inicio && i < inicio + 9000 ? 1 : 0
    const valor = activo * volumen * Math.sin(2 * Math.PI * frecuencia * i / 16000) + (r() - 0.5) * 0.05
    datos.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(valor * 32767))), i * 2)
  }
  const c = Buffer.alloc(44)
  c.write('RIFF', 0); c.writeUInt32LE(36 + datos.length, 4); c.write('WAVE', 8); c.write('fmt ', 12)
  c.writeUInt32LE(16, 16); c.writeUInt16LE(1, 20); c.writeUInt16LE(1, 22); c.writeUInt32LE(16000, 24)
  c.writeUInt32LE(32000, 28); c.writeUInt16LE(2, 32); c.writeUInt16LE(16, 34); c.write('data', 36); c.writeUInt32LE(datos.length, 40)
  return Buffer.concat([c, datos])
}

/** Categorías de cada tipo y cómo se dibuja (o suena) un ejemplo. */
export function categorias(tipo: Tipo): string[] {
  return entrada(tipo) === 'spec64' ? ['grave', 'agudo'] : entrada(tipo) === 'gray28' ? ['vertical', 'horizontal'] : ['circulo', 'cuadrado']
}
export function ejemplo(tipo: Tipo, categoria: string, semilla: number): { nombre: string; datos: Buffer; mime: string } {
  const r = azar(semilla)
  if (entrada(tipo) === 'spec64') return { nombre: `${categoria}_${semilla}.wav`, mime: 'audio/wav', datos: wav(categoria === 'grave' ? 300 : 1500, r) }
  if (entrada(tipo) === 'gray28') {
    const pos = 8 + Math.floor(r() * 12), grosor = 3 + Math.floor(r() * 2)
    return { nombre: `${categoria}_${semilla}.png`, mime: 'image/png', datos: png(28, 28, (x, y) => {
      const raya = categoria === 'vertical' ? Math.abs(x - pos) < grosor && y > 3 && y < 25 : Math.abs(y - pos) < grosor && x > 3 && x < 25
      const v = raya ? 230 + Math.floor(r() * 25) : Math.floor(r() * 25)
      return [v, v, v]
    }) }
  }
  const cx = 20 + r() * 24, cy = 20 + r() * 24, tam = 10 + r() * 8
  const fondo: [number, number, number] = [Math.floor(r() * 60), Math.floor(r() * 60), Math.floor(r() * 60)]
  const color: [number, number, number] = categoria === 'circulo' ? [220, 60 + Math.floor(r() * 60), 40] : [40, 80 + Math.floor(r() * 60), 220]
  return { nombre: `${categoria}_${semilla}.png`, mime: 'image/png', datos: png(64, 64, (x, y) => {
    const dentro = categoria === 'circulo' ? (x - cx) ** 2 + (y - cy) ** 2 < tam ** 2 : Math.abs(x - cx) < tam && Math.abs(y - cy) < tam
    return dentro ? color : fondo
  }) }
}

/** ZIP con una carpeta por categoría y `porCategoria` archivos en cada una. */
export async function datasetZip(tipo: Tipo, porCategoria = 16, semilla = 1): Promise<Buffer> {
  const zip = new JSZip()
  for (const [c, categoria] of categorias(tipo).entries())
    for (let i = 0; i < porCategoria; i++) {
      const e = ejemplo(tipo, categoria, semilla * 1000 + c * 100 + i)
      zip.file(`${categoria}/${e.nombre}`, e.datos)
    }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}
