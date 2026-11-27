import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

// Seuls les fichiers du lecteur livré avec l'application sont servis à cette vue.
const asset = /^(?:index\.html|reader\.(?:css|mjs)|workbook\.(?:html|css|mjs)|exceljs\.min\.js|ssf\.js|pdf(?:\.worker)?\.min\.mjs|pdf_viewer\.(?:css|mjs)|(?:images|cmaps|standard_fonts|wasm|iccs)\/[\w-]+\.[\w]+)$/
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.gif': 'image/gif',
}
const policy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; frame-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'"

export async function readerAsset(appRoot: string, name: string) {
  if (!asset.test(name)) return new Response(null, { status: 404 })
  try {
    const bytes = await readFile(join(appRoot, 'dist/document-reader', name))
    return new Response(bytes, { headers: {
      'Content-Type': mime[extname(name)] ?? 'application/octet-stream',
      'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff',
    } })
  } catch {
    return new Response(null, { status: 404 })
  }
}
