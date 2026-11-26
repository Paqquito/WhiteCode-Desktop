import { AnnotationMode, getDocument, GlobalWorkerOptions, PasswordResponses } from './pdf.min.mjs'
import { EventBus, PDFLinkService, PDFViewer } from './pdf_viewer.mjs'

const byId = id => document.getElementById(id)
const viewport = byId('viewport')
const status = byId('status')
const zoom = byId('zoom')
const rail = byId('rail')
const drawer = byId('drawer')
const thumbs = byId('thumbs')
const bus = new EventBus()
const links = new PDFLinkService({ eventBus: bus })
const viewer = new PDFViewer({
  container: viewport, eventBus: bus, linkService: links,
  annotationMode: AnnotationMode.ENABLE, removePageBorders: true, imageResourcesPath: './images/',
})
links.setViewer(viewer)
GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', location.href).href
let pdf
let fit = true
let current = 1
let thumbnails

function showError(message) {
  status.setAttribute('role', 'alert')
  status.textContent = message
  status.hidden = false
}

function updateZoom() {
  const scale = viewer.currentScale
  zoom.options[0].textContent = fit ? `Largeur · ${Math.round(scale * 100)} %` : 'Largeur'
  zoom.value = fit ? 'page-width' : [...zoom.options].find(o => Number(o.value) === scale)?.value ?? ''
  byId('minus').disabled = scale <= .5
  byId('plus').disabled = scale >= 4
}
function setZoom(value) {
  fit = value === 'page-width'
  viewer.currentScaleValue = value
  updateZoom()
}
zoom.onchange = () => setZoom(zoom.value)
for (const [id, direction] of [['minus', -1], ['plus', 1]]) {
  byId(id).onclick = () => {
    const steps = [...zoom.options].slice(1).map(o => Number(o.value))
    if (direction < 0) steps.reverse()
    const next = steps.find(step => direction * (step - viewer.currentScale) > .001)
    if (next) setZoom(String(next))
  }
}
new ResizeObserver(() => {
  if (pdf && fit) viewer.currentScaleValue = 'page-width'
}).observe(viewport)
bus.on('scalechanging', updateZoom)

function updatePosition(page) {
  current = page
  byId('position').textContent = `${page} / ${pdf.numPages}`
  const marks = byId('marks').children
  const active = Math.min(marks.length - 1, Math.floor((page - 1) * marks.length / pdf.numPages))
  for (let i = 0; i < marks.length; i++) marks[i].classList.toggle('current', i === active)
  thumbs.querySelector('[aria-current]')?.removeAttribute('aria-current')
  thumbs.children[page - 1]?.setAttribute('aria-current', 'page')
  if (!drawer.hidden) thumbs.children[page - 1]?.scrollIntoView({ block: 'nearest' })
  rail.setAttribute('aria-label', `Afficher les miniatures, page ${page} sur ${pdf.numPages}`)
}
bus.on('pagechanging', ({ pageNumber }) => updatePosition(pageNumber))

// Keep thumbnail canvases only around the visible part of the open drawer.
function observeThumbnails() {
  const jobs = new Map()
  const clear = canvas => {
    jobs.get(canvas)?.task?.cancel()
    jobs.delete(canvas)
    canvas.width = 1
    canvas.height = 1
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const canvas = entry.target.querySelector('canvas')
      if (!entry.isIntersecting) { clear(canvas); continue }
      if (jobs.has(canvas)) continue
      const job = {}
      jobs.set(canvas, job)
      void pdf.getPage(Number(entry.target.value)).then(async page => {
        if (jobs.get(canvas) !== job) return
        const size = page.getViewport({ scale: 1 })
        const preview = page.getViewport({ scale: 180 / Math.max(size.width, size.height) })
        canvas.style.aspectRatio = `${size.width} / ${size.height}`
        canvas.width = Math.ceil(preview.width)
        canvas.height = Math.ceil(preview.height)
        job.task = page.render({ canvas, viewport: preview })
        await job.task.promise
      }).catch(() => { /* Une miniature indisponible reste accessible par son numéro. */ })
    }
  }, { root: thumbs, rootMargin: '120px' })
  for (const button of thumbs.children) observer.observe(button)
  return () => { observer.disconnect(); for (const canvas of jobs.keys()) clear(canvas) }
}

function openDrawer() {
  if (!drawer.hidden || !pdf) return
  drawer.hidden = false
  rail.setAttribute('aria-expanded', 'true')
  thumbs.children[current - 1]?.scrollIntoView({ block: 'nearest' })
  thumbnails = observeThumbnails()
}
function closeDrawer() {
  if (drawer.hidden) return
  drawer.hidden = true
  rail.setAttribute('aria-expanded', 'false')
  thumbnails?.()
}
rail.onpointerenter = openDrawer
function focusThumbnails() {
  openDrawer()
  thumbs.children[current - 1]?.focus({ preventScroll: true })
}
rail.onclick = focusThumbnails
const nav = byId('navigation')
nav.onpointerleave = () => { if (!drawer.contains(document.activeElement)) closeDrawer() }
nav.onfocusout = e => { if (!nav.contains(e.relatedTarget)) closeDrawer() }
nav.onkeydown = e => {
  if (e.target === rail && ['Enter', ' ', 'ArrowRight', 'ArrowDown'].includes(e.key)) {
    e.preventDefault()
    focusThumbnails()
    return
  }
  if (e.key === 'Escape') { rail.focus(); closeDrawer() }
  if (e.key === 'ArrowDown') { e.preventDefault(); (document.activeElement.nextElementSibling ?? thumbs.firstElementChild)?.focus() }
  if (e.key === 'ArrowUp') { e.preventDefault(); (document.activeElement.previousElementSibling ?? thumbs.lastElementChild)?.focus() }
}
thumbs.onclick = e => {
  const button = e.target.closest('button')
  if (!button) return
  viewer.currentPageNumber = Number(button.value)
  viewport.focus({ preventScroll: true })
  closeDrawer()
}

bus.on('pagesinit', () => {
  const count = pdf.numPages
  const first = viewer.getPageView(0).viewport
  for (let i = 1; i <= count; i++) {
    const button = document.createElement('button')
    button.className = 'thumb'
    button.value = String(i)
    button.setAttribute('aria-label', `Page ${i}`)
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    canvas.width = canvas.height = 1
    canvas.style.aspectRatio = `${first.width} / ${first.height}`
    button.append(String(i), canvas)
    thumbs.append(button)
  }
  for (let i = 0; i < Math.min(count, 32); i++) byId('marks').append(document.createElement('i'))
  byId('count').textContent = `${count} page${count > 1 ? 's' : ''}`
  nav.hidden = count === 1
  byId('tools').hidden = false
  setZoom('page-width')
  updatePosition(1)
})
bus.on('pagerendered', ({ error }) => {
  if (error) showError('Cette page n’a pas pu être affichée.')
  else if (status.getAttribute('role') !== 'alert') status.hidden = true
})

// Print the original PDF through Chromium, including pages outside the visible area.
let printFrame
byId('print').onclick = () => {
  if (printFrame) { printFrame.contentWindow.print(); return }
  printFrame = document.createElement('iframe')
  printFrame.title = 'Impression du PDF'
  printFrame.className = 'print-frame'
  printFrame.onload = () => printFrame.contentWindow.print()
  printFrame.src = '../file'
  document.body.append(printFrame)
}

try {
  const response = await fetch('../file')
  if (!response.ok) throw Error('Document indisponible')
  const loading = getDocument({
    data: new Uint8Array(await response.arrayBuffer()), cMapUrl: './cmaps/', cMapPacked: true,
    standardFontDataUrl: './standard_fonts/', wasmUrl: './wasm/', iccUrl: './iccs/',
    isEvalSupported: false, enableXfa: false,
  })
  loading.onPassword = (submit, reason) => {
    const form = byId('unlock')
    const input = byId('password')
    byId('password-error').textContent = reason === PasswordResponses.INCORRECT_PASSWORD ? 'Mot de passe incorrect.' : ''
    form.hidden = false
    input.focus()
    form.onsubmit = event => {
      event.preventDefault()
      const value = input.value
      input.value = ''
      form.hidden = true
      submit(value)
    }
  }
  pdf = await loading.promise
  links.setDocument(pdf)
  viewer.setDocument(pdf)
} catch (error) {
  showError(error.name === 'PasswordException' ? 'Ce PDF est protégé par un mot de passe.' : 'Impossible de lire ce document.')
}
