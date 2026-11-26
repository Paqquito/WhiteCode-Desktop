import { cp, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function buildDocumentReader(desktop: string, out: string) {
  const dest = join(out, 'document-reader')
  const pdf = join(desktop, 'node_modules', 'pdfjs-dist')
  await mkdir(dest, { recursive: true })
  await cp(join(desktop, 'src/document-reader'), dest, { recursive: true })
  for (const file of ['build/pdf.min.mjs', 'build/pdf.worker.min.mjs', 'web/pdf_viewer.mjs',
    'web/pdf_viewer.css', 'web/images', 'cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE']) {
    await cp(join(pdf, file), join(dest, file.split('/').pop()!), { recursive: true })
  }
}
