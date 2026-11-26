import { app, BrowserWindow, ipcMain, type WebContents } from 'electron'
import { join } from 'node:path'
import { readDirectory } from '../../src/main/workspace/files'
import { registerBrowserIpc, registerPreviewScheme } from '../../src/main/browser/surfaces'

const [directory, project, preload] = process.argv.slice(2)
registerPreviewScheme()
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.setPath('userData', join(directory!, 'profile'))
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor<T>(label: string, check: () => Promise<T> | T): Promise<NonNullable<T>> {
  const end = Date.now() + 40000
  do {
    const result = await check()
    if (result) return result as NonNullable<T>
    await pause(100)
  } while (Date.now() < end)
  throw Error('Aperçu indisponible : ' + label)
}

async function painted(guest: WebContents, rgb: number[]) {
  if (guest.isDestroyed()) return false
  const image = await guest.capturePage().catch((error: Error) => {
    if (guest.isDestroyed() || error.message.includes('UnknownVizError')) return undefined
    throw error
  })
  if (!image || image.isEmpty()) return false
  const size = image.getSize()
  if (!size.width || !size.height) return false
  // Exclure la barre d’outils et les miniatures des autres pages.
  const bytes = image.crop({x:Math.floor(size.width * .4), y:Math.floor(size.height * .2),
    width:Math.max(1, Math.floor(size.width * .45)), height:Math.max(1, Math.floor(size.height * .65))}).toBitmap()
  let count = 0
  for (let i = 0; i < bytes.length; i += 16) {
    if (Math.abs(bytes[i]! - rgb[2]!) < 12 && Math.abs(bytes[i+1]! - rgb[1]!) < 12 &&
        Math.abs(bytes[i+2]! - rgb[0]!) < 12 && ++count > 250) return true
  }
  return false
}

async function run() {
  await app.whenReady()
  const win = new BrowserWindow({width: 1200, height: 900, webPreferences: {preload, backgroundThrottling: false}})
  ipcMain.handle('files:read-dir', (_, p) => readDirectory(p.root, p.path))
  let textReads = 0
  ipcMain.handle('files:read-file', () => { textReads++; return {ok:false, reason:'binary'} })
  registerBrowserIpc(ipcMain, () => win)
  await win.loadFile(join(directory!, 'index.html'), {query:{project: project!}})
  const inputs: Array<[string, number[]]> = [
    ['rapport.pdf', [23,153,121]], ['compte-rendu.docx', [206,128,53]],
    ['budget.xlsx', [70,125,196]], ['revue.pptx', [207,82,138]],
  ]
  for (const [name, rgb] of inputs) {
    const selector = JSON.stringify('.tree-row[title="' + name + '"]')
    await waitFor(name, () => win.webContents.executeJavaScript('Boolean(document.querySelector(' + selector + '))'))
    await win.webContents.executeJavaScript('document.querySelector(' + selector + ').click()')
    const guest = await waitFor(name + ' première page', async () => {
      const view = win.contentView.children[0] as Electron.WebContentsView | undefined
      if (!view?.getVisible() || !view.webContents.getURL().startsWith('app-preview:')) return
      if (await painted(view.webContents, rgb)) return view.webContents
    })
    guest.focus()
    const viewer = guest.mainFrame.framesInSubtree.find(f => f.url.startsWith('chrome-extension:'))
    if (!viewer) throw Error('Cadre du lecteur absent : ' + guest.mainFrame.framesInSubtree.map(f => f.url).join(', '))
    await viewer.executeJavaScript(`(() => {
      function pageField(root) {
        const field = root.querySelector('input#pageSelector')
        if (field) return field
        for (const el of root.querySelectorAll('*')) {
          const child = el.shadowRoot && pageField(el.shadowRoot)
          if (child) return child
        }
      }
      const field = pageField(document)
      field.focus()
      field.value = '2'
      field.dispatchEvent(new Event('change', {bubbles:true, composed:true}))
      field.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true, composed:true}))
      field.blur()
    })()`, true)
    await waitFor(name + ' seconde page', () => painted(guest, [171,93,193]))
    if (BrowserWindow.getAllWindows().length !== 1 || textReads) throw Error('Ouverture hors du lecteur')
    console.log('Lu : ' + name)
  }
}
run().then(() => app.exit(0), error => { console.error(error); app.exit(1) })
