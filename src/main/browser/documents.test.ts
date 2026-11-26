import { expect, test } from 'bun:test'
import { mkdtemp, writeFile, readFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readDocument } from './documents.js'
import { browserUrl } from '../../shared/browser.js'

test('browser URLs admit web and localhost but reject privileged schemes and credentials', () => {
  expect(browserUrl('example.com')).toBe('https://example.com/')
  expect(browserUrl('localhost:3000')).toBe('http://localhost:3000/')
  for (const url of [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,hello',
    'https://user:secret@example.com',
    '',
  ])
    expect(() => browserUrl(url)).toThrow()
})
test('document preview confines real paths and preserves the HTML draft', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sample-doc-'))
  const outside = await mkdtemp(join(tmpdir(), 'sample-doc-outside-'))
  try {
    const html = join(directory, 'page.html')
    await writeFile(html, '<h1>Original</h1>')
    expect(
      Buffer.from(
        (await readDocument(directory, html, '<h1>Brouillon</h1>')).body,
      ).toString(),
    ).toContain('Brouillon')
    await writeFile(join(outside, 'outside.html'), '<h1>Secret</h1>')
    await symlink(outside, join(directory, 'outside'), process.platform === 'win32' ? 'junction' : 'dir')
    await expect(
      readDocument(directory, join(directory, 'outside', 'outside.html')),
    ).rejects.toThrow('hors du projet')
    const bad = join(directory, 'bad.pdf')
    await writeFile(bad, 'not a pdf')
    await expect(readDocument(directory, bad)).rejects.toThrow('invalide')
  } finally {
    await rm(directory, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})
test('office conversion uses LibreOffice locally without modifying the original', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sample-office-test-'))
  try {
    const input = join(directory, 'fixture.rtf'),
      source = '{\\rtf1\\ansi\\b Revue du projet\\b0\\par Un document de test.}'
    await writeFile(input, source)
    const pdf = await readDocument(directory, input)
    expect(await readFile(input, 'utf8')).toBe(source)
      expect(pdf.mime).toBe('application/pdf')
    expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 35000)

test('les quatre documents du panneau fournissent des données PDF sans modifier les fichiers sources', async () => {
  const directory = join(import.meta.dir, '../../../test/fixtures/documents')
  for (const name of ['rapport.pdf', 'compte-rendu.docx', 'budget.xlsx', 'revue.pptx']) {
    const path = join(directory, name)
    const original = await readFile(path)
    const data = await readDocument(directory, path)
    expect(data.mime).toBe('application/pdf')
    expect(Buffer.from(data.body).subarray(0, 5).toString()).toBe('%PDF-')
    expect(await readFile(path)).toEqual(original)
  }
}, 100000)
