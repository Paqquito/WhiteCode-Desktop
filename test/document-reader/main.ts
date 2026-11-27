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
  const activeView = () => (win.contentView.children as Electron.WebContentsView[]).find(v => v.getVisible())?.webContents
  const selectFile = async (name: string) => {
    const selector = JSON.stringify('.tree-row[title="' + name + '"]')
    await waitFor(name, () => win.webContents.executeJavaScript('Boolean(document.querySelector(' + selector + '))'))
    await win.webContents.executeJavaScript('document.querySelector(' + selector + ').click()')
  }
  let word: WebContents | undefined
  let wordPosition: string
  const location = "JSON.stringify([document.querySelector('#position').textContent,document.querySelector('#zoom').value,document.querySelector('#viewport').scrollTop])"
  const inputs: Array<[string, number[]]> = [
    ['rapport.pdf', [23,153,121]], ['compte-rendu.docx', [206,128,53]],
    ['budget.xlsx', [70,125,196]], ['revue.pptx', [207,82,138]],
  ]
  for (const [name, rgb] of inputs) {
    await selectFile(name)
    if (name.endsWith('.xlsx')) {
      const workbook = await waitFor('grille du classeur', async () => {
        const wc = activeView()
        if (!wc?.getURL().endsWith('/workbook.html')) return
        if (await wc.executeJavaScript("document.querySelector('#status[role=alert]')?.textContent")) throw Error('Classeur illisible')
        if (await wc.executeJavaScript("document.querySelector('#status')?.hidden")) return wc
      })
      const js = (code: string) => workbook.executeJavaScript(code, true)
      if (await js("document.querySelector('#tabs').children.length") !== 2) throw Error('Feuilles absentes')
      await js("document.querySelector('#tabs').lastElementChild.click(); document.querySelector('#cell-2-1').click()")
      if (!await js("document.querySelector('#address').textContent==='A2' && document.querySelector('#tabs [aria-selected=true]').textContent==='Budget'"))
        throw Error('Sélection Excel')
      await selectFile('compte-rendu.docx')
      await waitFor('retour au même lecteur', () => activeView() === word)
      if (await word!.executeJavaScript(location) !== wordPosition!) throw Error('Position ou zoom du Word perdus')
      await selectFile(name)
      await waitFor('retour au même classeur', () => activeView() === workbook)
      if (!await js("document.querySelector('#address').textContent==='A2' && document.querySelector('#sheet').ariaLabel==='Budget'"))
        throw Error('Position Excel perdue')
      await js("document.querySelector('#print-view').click()")
      await waitFor('version imprimable', () => js("document.querySelector('#print-frame').contentDocument?.querySelector('#status')?.hidden"))
      console.log('Lu : ' + name)
      continue
    }
    if (name.endsWith('.docx')) await waitFor('indicateur de conversion', () => win.webContents.executeJavaScript(
      "document.querySelector('.reader-spinner') && getComputedStyle(document.querySelector('.reader-spinner')).animationName !== 'none'"))
    const guest = await waitFor(name + ' première page', async () => {
      const wc = activeView()
      if (!wc?.getURL().endsWith('/reader/index.html')) return
      const error = await wc.executeJavaScript("document.querySelector('#status[role=alert]')?.textContent")
      if (error) throw Error(error)
      if (await painted(wc, rgb)) return wc
    })
    const js = (code: string) => guest.executeJavaScript(code, true)
    await waitFor('premier rendu', () => js("document.querySelector('#status')?.hidden"))
    if (!await js("document.querySelector('#zoom').value === 'page-width'")) throw Error('Zoom initial')
    const width = () => js("document.querySelector('.pdfViewer .page').getBoundingClientRect().width")
    const fullWidth = await width()
    win.setSize(890, 900)
    await waitFor('adaptation à la largeur', async () => await width() < fullWidth - 20 &&
      await js("Math.abs(document.querySelector('#viewport').clientWidth - document.querySelector('.page').clientWidth) < 4"))
    await js("document.querySelector('#plus').click()")
    if (await js("document.querySelector('#zoom').value === 'page-width'")) throw Error('Zoom manuel')
    await js("const zoom = document.querySelector('#zoom'); zoom.value='page-width'; zoom.dispatchEvent(new Event('change'))")
    const point = await js("const box = document.querySelector('#rail').getBoundingClientRect(); ({x:Math.round(box.x+box.width/2), y:Math.round(box.y+box.height/2)})")
    guest.sendInputEvent({type:'mouseMove', ...point})
    await waitFor('miniatures rendues', () => js("!document.querySelector('#drawer').hidden && document.querySelector('.thumb canvas').width > 1"))
    guest.sendInputEvent({type:'mouseMove', x:250, y:100})
    await waitFor('fermeture des miniatures', () => js("document.querySelector('#drawer').hidden"))
    win.focus()
    guest.focus()
    await js("document.querySelector('#rail').focus()")
    guest.sendInputEvent({type:'keyDown', keyCode:'Enter'})
    guest.sendInputEvent({type:'keyUp', keyCode:'Enter'})
    await waitFor('accès clavier aux miniatures', () => js("document.activeElement.classList.contains('thumb')"))
    await js("document.querySelector('.thumb[value=\"2\"]').click()")
    await waitFor(name + ' seconde page', () => painted(guest, [171,93,193]))
    if (!await js("document.querySelector('#drawer').hidden && document.querySelector('.thumb[aria-current]').value === '2'"))
      throw Error('Position dans le document')
    win.setSize(1200, 900)
    if (name.endsWith('.docx')) {
      word = guest
      await js("const field = document.querySelector('#zoom'); field.value='1.5'; field.dispatchEvent(new Event('change'))")
      await waitFor('zoom Word à 150 %', () => js("document.querySelector('#zoom').value === '1.5'"))
      wordPosition = await js(location)
    }
    if (BrowserWindow.getAllWindows().length !== 1 || textReads) throw Error('Ouverture hors du lecteur')
    console.log('Lu : ' + name)
  }
  if (win.contentView.children.length !== 4) throw Error('Nombre de lecteurs ouverts incorrect')
  await win.webContents.executeJavaScript("document.querySelector('[aria-label=\"Fermer compte-rendu.docx\"]').click()")
  await waitFor('libération du Word à la fermeture', () => word?.isDestroyed())
}
run().then(() => app.exit(0), error => { console.error(error); app.exit(1) })
