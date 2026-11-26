import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { officeDirectory, officeVersion } from '../src/main/browser/officeRuntime'

const archiveName = `LibreOfficePortable_${officeVersion}_MultilingualStandard.paf.exe`
const url = `https://download.documentfoundation.org/libreoffice/portable/${officeVersion}/${archiveName}`
const sha256 = '4bde93374aef4409243505b20d16561a4628ac7591457dd01fc6e1ccf571ba65'

export async function prepareOfficeReader(appRoot: string) {
  if (process.platform !== 'win32') return
  const target = officeDirectory(appRoot)
  const ready = () => existsSync(join(target, 'program/soffice.com')) && existsSync(join(target, 'SOURCE.txt'))
  if (ready()) return
  await mkdir(dirname(target), {recursive: true})
  const stage = await mkdtemp(join(dirname(target), '.prepare-'))
  try {
    let archive = process.env.WHITECODE_OFFICE_ARCHIVE
    if (!archive) {
      archive = join(stage, archiveName)
      console.log('Téléchargement du moteur de lecture Office pour la distribution Windows…')
      const response = await fetch(url)
      if (!response.ok) throw Error(`Téléchargement du lecteur refusé (HTTP ${response.status}).`)
      await Bun.write(archive, response)
    }
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(archive)) hash.update(chunk)
    if (hash.digest('hex') !== sha256) throw Error('Archive du lecteur Office invalide (SHA-256).')

    const installed = join(process.env.ProgramFiles || 'C:\\Program Files', '7-Zip/7z.exe')
    const unpack = spawnSync(existsSync(installed) ? installed : '7z',
      ['x', '-y', '-o' + stage, resolve(archive), 'App/libreoffice/*'], {windowsHide:true, stdio:'pipe'})
    if (unpack.error || unpack.status !== 0) throw Error('Extraction du lecteur impossible. 7-Zip est requis sur la machine de construction. ' + (unpack.error?.message || unpack.stderr.toString()))
    const extracted = join(stage, 'App/libreoffice')
    for (const file of ['program/soffice.com', 'program/soffice.bin', 'license.txt', 'NOTICE']) {
      if (!existsSync(join(extracted, file))) throw Error('Moteur de lecture incomplet : ' + file)
    }
    await writeFile(join(extracted, 'SOURCE.txt'), [
      'LibreOffice ' + officeVersion + ' — The Document Foundation / PortableApps.com',
      'Distribution originale : ' + url, 'SHA-256 : ' + sha256,
      'Code source : https://downloadarchive.documentfoundation.org/libreoffice/old/26.2.4.2/src/',
      'Les licences et attributions accompagnent ces binaires dans license.txt, LICENSE.html, NOTICE et CREDITS.fodt.',
    ].join('\n') + '\n')
    try { await rename(extracted, target) } catch (error) { if (!ready()) throw error }
  } finally {
    await rm(stage, {recursive:true, force:true, maxRetries:3})
  }
}
