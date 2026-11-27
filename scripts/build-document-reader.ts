import { cp, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function buildDocumentReader(desktop: string, out: string) {
  const dest = join(out, 'document-reader')
  const pdf = join(desktop, 'node_modules', 'pdfjs-dist')
  await mkdir(dest, { recursive: true })
  await cp(join(desktop, 'src/document-reader'), dest, { recursive: true })
  const excel = join(desktop, 'node_modules/exceljs')
  await cp(join(excel, 'dist/exceljs.min.js'), join(dest, 'exceljs.min.js'))
  await cp(join(excel, 'LICENSE'), join(dest, 'LICENSE-exceljs'))
  const ssf = join(desktop, 'node_modules/ssf')
  await cp(join(ssf, 'ssf.js'), join(dest, 'ssf.js'))
  await cp(join(ssf, 'LICENSE'), join(dest, 'LICENSE-ssf'))
  for (const file of ['build/pdf.min.mjs', 'build/pdf.worker.min.mjs', 'web/pdf_viewer.mjs',
    'web/pdf_viewer.css', 'web/images', 'cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE']) {
    await cp(join(pdf, file), join(dest, file.split('/').pop()!), { recursive: true })
  }
}
