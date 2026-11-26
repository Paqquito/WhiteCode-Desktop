import { expect, test } from 'bun:test'
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import electron from 'electron'

test('sélection et lecture de deux pages, feuilles ou diapositives dans le panneau Fichiers', async () => {
  const desktop = resolve(import.meta.dir, '../../..')
  const directory = await mkdtemp(join(tmpdir(), 'whitecode-lecteur-'))
  try {
    for (const [entry, target, format] of [['ui.tsx','browser','iife'], ['main.ts','node','cjs']] as const) {
      const result = await Bun.build({entrypoints:[join(desktop, 'test/document-reader', entry)],
        outdir:directory, target, format, external:['electron'], naming:target === 'node' ? 'main.cjs' : 'ui.js'})
      if (!result.success) throw new AggregateError(result.logs)
    }
    const css = pathToFileURL(join(desktop, 'dist/renderer/styles.css')).href
    await writeFile(join(directory, 'index.html'), '<meta charset="utf-8"><link rel="stylesheet" href="' + css + '"><style>#root{height:100vh;display:flex}#root>.panel{flex:1}</style><div id="root"></div><script src="ui.js"></script>')
    const env = {...process.env}
    delete env.ELECTRON_RUN_AS_NODE
    if (process.platform === 'win32') env.LIBREOFFICE_PATH = join(directory, 'absent', 'soffice.com')
    const appRoot = process.env.DESKTOP_TEST_READER_APP ?? desktop
    await symlink(join(appRoot, 'dist'), join(directory, 'dist'), process.platform === 'win32' ? 'junction' : 'dir')
    if (process.platform === 'win32') await symlink(join(appRoot, 'vendor'), join(directory, 'vendor'), 'junction')
    await writeFile(join(directory, 'package.json'), JSON.stringify({name:'reader-test', main:'main.cjs'}))
    const {stdout} = await promisify(execFile)(electron as unknown as string, [directory,
      directory, join(desktop, 'test/fixtures/documents'), join(appRoot, 'dist/preload.js')], {env, timeout:180000, windowsHide:true})
    for (const ext of ['pdf','docx','xlsx','pptx']) expect(stdout).toContain('.' + ext)
  } finally {
    await rm(directory, {recursive:true, force:true, maxRetries:3})
  }
}, 195000)
