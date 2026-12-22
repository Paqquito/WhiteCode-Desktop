import { expect, test } from 'bun:test'
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareAttachment } from './attachments.js'

test('un document déposé et une grande image gardent leur chemin pour le convertisseur actif', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'conversion-source-'))
  try {
    const doc = join(dir, 'entrée.docx')
    await writeFile(doc, Buffer.from([0x50, 0x4b, 0, 0]))
    expect((await prepareAttachment(doc)).kind).toBe('rejected')
    expect(await prepareAttachment(doc, true)).toMatchObject({ kind: 'file', path: doc })
    const pdf = join(dir, 'Rapport.PDF')
    await writeFile(pdf, '%PDF-1.7')
    expect(await prepareAttachment(pdf, true)).toMatchObject({ kind: 'file', path: pdf })
    const markdown = join(dir, 'source.md')
    await writeFile(markdown, '# Rapport')
    expect(await prepareAttachment(markdown, true)).toMatchObject({ kind: 'text', conversionSource: true, text: '# Rapport' })
    const image = join(dir, 'image.jpeg')
    const handle = await open(image, 'w')
    try { await handle.truncate(6 * 1024 * 1024) } finally { await handle.close() }
    expect((await prepareAttachment(image)).kind).toBe('rejected')
    expect(await prepareAttachment(image, true)).toMatchObject({ kind: 'file', path: image })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a large MP4 is a local meeting reference only when Réunions is active', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sample-attachment-'))
  try {
    const name = "Enregistrement d’écran de l'équipe.mp4"
    const path = join(dir, name)
    const file = await open(path, 'w')
    const bytes = 553849407
    try { await file.truncate(bytes) } finally { await file.close() }
    expect(await prepareAttachment(path)).toMatchObject({ kind: 'rejected' })
  } finally { await rm(dir, { recursive: true, force: true }) }
})
