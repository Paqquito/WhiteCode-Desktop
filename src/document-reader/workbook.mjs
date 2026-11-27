const el = id => document.getElementById(id)
const grid = el('grid')
const plane = el('plane')
const book = new ExcelJS.Workbook()
const memories = new Map()
let sheet, memory, rows, cols, ranges, merges, frame
let scale = 1
let theme = []

function letters(n) {
  let label = ''
  while (n > 0) { n--; label = String.fromCharCode(65 + n % 26) + label; n = Math.floor(n / 26) }
  return label
}
function coordinates(ref) {
  const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref)
  if (!match) return null
  let col = 0
  for (const ch of match[1].toUpperCase()) col = col * 26 + ch.charCodeAt(0) - 64
  return { row: Number(match[2]), col }
}
function range(ref) {
  if (typeof ref !== 'string') return null
  const [first, last = first] = ref.split(':')
  const a = coordinates(first), b = coordinates(last)
  return a && b ? { top: a.row, left: a.col, bottom: b.row, right: b.col } : null
}
function valueOf(cell) {
  if (!cell) return ''
  const value = cell.value
  if (value == null) return ''
  if (value instanceof Date || typeof value !== 'object') return value
  if ('result' in value || cell.formula) {
    const result = cell.result
    return result?.error ?? result ?? ''
  }
  return value.error ?? cell.text
}
function formatted(cell) {
  const value = valueOf(cell)
  if (typeof value === 'number' || value instanceof Date) {
    try { return SSF.format(cell.numFmt || (value instanceof Date ? 'yyyy-mm-dd' : 'General'), value, { date1904: !!book.properties.date1904 }) }
    catch { return String(value) }
  }
  return String(value)
}
function color(spec) {
  const hex = spec?.argb?.slice(-6) ?? theme[spec?.theme]
  if (!/^[\da-f]{6}$/i.test(hex ?? '')) return ''
  const tint = spec.tint || 0
  const rgb = hex.match(/../g).map(pair => {
    const n = parseInt(pair, 16)
    return Math.round(tint < 0 ? n * (1 + tint) : n + (255 - n) * tint)
  })
  return 'rgb(' + rgb.join(',') + ')'
}
function readTheme() {
  const xml = book.model.themes?.theme1
  if (!xml) return []
  const scheme = new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS('*', 'clrScheme')[0]
  return ['lt1','dk1','lt2','dk2','accent1','accent2','accent3','accent4','accent5','accent6','hlink','folHlink'].map(key => {
    const c = scheme?.getElementsByTagNameNS('*', key)[0]?.firstElementChild
    return c?.getAttribute('lastClr') || c?.getAttribute('val')
  })
}

// Offsets include hidden/filtered indices as zero-width intervals. Binary search
// locates visible rows and columns without constructing a DOM node per cell.
function axis(count, size) {
  const offsets = new Float64Array(count + 2)
  for (let i = 1; i <= count; i++) offsets[i + 1] = offsets[i] + Math.round(size(i) * scale)
  return { count, offsets, total: offsets[count + 1] }
}
function at(axis, pixel) {
  let lo = 1, hi = axis.count
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (axis.offsets[mid + 1] <= pixel) lo = mid + 1
    else hi = mid
  }
  return lo
}
function visible(axis, offset, space, frozen) {
  const entries = []
  function add(start, end, pin) {
    for (let n = start; n <= end && axis.offsets[n] < (pin ? space : offset + space); n++) {
      const size = axis.offsets[n + 1] - axis.offsets[n]
      if (size) entries.push({ n, size, pos: axis.offsets[n] + (pin ? offset : 0), pin })
    }
  }
  add(1, Math.min(axis.count, frozen), true)
  add(Math.max(frozen + 1, at(axis, offset)), axis.count, false)
  return entries
}
function rebuildAxes() {
  const usedCols = Math.max(sheet.columnCount, sheet.columns?.length ?? 0)
  cols = axis(Math.max(26, usedCols), n => {
    const col = sheet.columns?.[n - 1]
    return col?.hidden ? 0 : Math.max(8, (col?.width ?? sheet.properties.defaultColWidth ?? 9) * 7)
  })
  rows = axis(Math.max(100, sheet.rowCount), n => {
    const row = sheet.findRow(n)
    if (row?.hidden) return 0
    for (const [key, value] of memory.filters) {
      const [index, c] = key.split(':').map(Number)
      const r = ranges[index]
      if (n > r.top && n <= r.bottom && formatted(row?.findCell(c)) !== value) return 0
    }
    return Math.max(4, (row?.height || sheet.properties.defaultRowHeight || 15) * 4 / 3)
  })
  plane.style.width = cols.total + 'px'
  plane.style.height = rows.total + 'px'
  grid.setAttribute('aria-rowcount', String(rows.count))
  grid.setAttribute('aria-colcount', String(cols.count))
}
function markSelection(r, c) {
  const cell = sheet.findCell(r, c)?.master
  memory.row = cell?.row ?? r
  memory.col = cell?.col ?? c
  el('address').textContent = letters(memory.col) + memory.row
  el('formula').value = cell?.formula ? '=' + cell.formula : formatted(cell)
}
function box(node, x, y, w, h) {
  Object.assign(node.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
}
function heading(text, selected) {
  const node = document.createElement('div')
  node.className = 'heading' + (selected ? ' selected' : '')
  node.textContent = text
  return node
}
function filterControl(index, col) {
  const select = document.createElement('select')
  const key = index + ':' + col
  select.className = 'filter' + (memory.filters.has(key) ? ' applied' : '')
  select.setAttribute('aria-label', 'Filtrer la colonne ' + letters(col))
  select.append(new Option('Toutes les valeurs', 'all'))
  const populate = () => {
    if (select.length > 1) return
    const values = new Set()
    const r = ranges[index]
    for (let i = r.top + 1; i <= Math.min(sheet.rowCount, r.bottom); i++) values.add(formatted(sheet.findCell(i, col)))
    for (const v of values) select.append(new Option(v || '(Vide)', 'v' + v))
    select.value = memory.filters.has(key) ? 'v' + memory.filters.get(key) : 'all'
  }
  select.onfocus = populate
  select.onpointerdown = populate
  select.onchange = () => {
    if (select.value === 'all') memory.filters.delete(key)
    else memory.filters.set(key, select.value.slice(1))
    markSelection(ranges[index].top, col)
    rebuildAxes()
    draw()
    grid.focus({ preventScroll: true })
  }
  return select
}
function styleCell(node, cell) {
  if (!cell) return
  const font = cell.font ?? {}, align = cell.alignment ?? {}
  node.style.backgroundColor = color(cell.fill?.fgColor)
  node.style.color = color(font.color)
  if (font.name) node.style.fontFamily = font.name + ', sans-serif'
  if (font.size) node.style.fontSize = font.size * scale + 'pt'
  if (font.bold) node.style.fontWeight = 'bold'
  if (font.italic) node.style.fontStyle = 'italic'
  if (font.underline) node.style.textDecoration = 'underline'
  if (align.wrapText) node.style.whiteSpace = 'pre-wrap'
  const numeric = typeof valueOf(cell) === 'number' || valueOf(cell) instanceof Date
  node.style.justifyContent = ({right:'end', center:'center', left:'start'})[align.horizontal] ?? (numeric ? 'end' : 'start')
  node.style.alignItems = ({top:'start', middle:'center', bottom:'end'})[align.vertical] ?? 'center'
  for (const side of ['top', 'bottom', 'left', 'right']) {
    const line = cell.border?.[side]
    if (line?.style) node.style.setProperty('border-' + side, '1px solid ' + (color(line.color) || '#777'))
  }
}
function draw() {
  if (!sheet) return
  const x = grid.scrollLeft, y = grid.scrollTop
  const view = sheet.views.find(v => v.state === 'frozen')
  const columns = visible(cols, x, grid.clientWidth, view?.xSplit ?? 0)
  const lines = visible(rows, y, grid.clientHeight, view?.ySplit ?? 0)
  const heads = document.createDocumentFragment(), nums = document.createDocumentFragment(), cells = document.createDocumentFragment()
  for (const col of columns) {
    const h = heading(letters(col.n), col.n === memory.col)
    box(h, col.pos - x, 0, col.size, 21)
    if (col.pin) h.style.zIndex = '1'
    heads.append(h)
  }
  const drawnMerges = new Set()
  for (const row of lines) {
    const h = heading(row.n, row.n === memory.row)
    box(h, 0, row.pos - y, 40, row.size)
    if (row.pin) h.style.zIndex = '1'
    nums.append(h)
    const rowNode = document.createElement('div')
    rowNode.setAttribute('role', 'row')
    rowNode.setAttribute('aria-rowindex', row.n)
    for (const col of columns) {
      const cell = sheet.findCell(row.n, col.n)?.master
      const r = cell?.row ?? row.n, c = cell?.col ?? col.n
      const merged = cell?.isMerged && merges.get(cell.address)
      if (merged && drawnMerges.has(cell.address)) continue
      if (merged) drawnMerges.add(cell.address)
      const node = document.createElement('div')
      node.className = 'cell'
      node.id = 'cell-' + r + '-' + c
      node.dataset.row = r
      node.dataset.col = c
      node.setAttribute('role', 'gridcell')
      node.setAttribute('aria-colindex', c)
      const selected = memory.row === r && memory.col === c
      node.setAttribute('aria-selected', selected)
      if (selected) grid.setAttribute('aria-activedescendant', node.id)
      const width = merged ? cols.offsets[merged.right + 1] - cols.offsets[c] : col.size
      const height = merged ? rows.offsets[merged.bottom + 1] - rows.offsets[r] : row.size
      box(node, cols.offsets[c] + (col.pin ? x : 0), rows.offsets[r] + (row.pin ? y : 0), width, height)
      node.style.zIndex = String((row.pin ? 4 : 0) + (col.pin ? 2 : 0) + (selected ? 1 : 0))
      const text = document.createElement('span')
      text.textContent = formatted(cell)
      node.append(text)
      const index = ranges.findIndex(area => area.top === r && c >= area.left && c <= area.right)
      if (index >= 0) node.append(filterControl(index, c))
      styleCell(node, cell)
      rowNode.append(node)
    }
    cells.append(rowNode)
  }
  el('letters').replaceChildren(heads)
  el('numbers').replaceChildren(nums)
  plane.replaceChildren(cells)
}
function schedule() { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw) }
grid.onscroll = schedule
new ResizeObserver(schedule).observe(grid)
grid.onclick = event => {
  if (event.target.closest('select')) return
  const node = event.target.closest('.cell')
  if (!node) return
  markSelection(Number(node.dataset.row), Number(node.dataset.col))
  draw()
  grid.focus({ preventScroll: true })
}
grid.onkeydown = event => {
  if (event.target !== grid) return
  const directions = { ArrowLeft: [0,-1], ArrowRight: [0,1], ArrowUp: [-1,0], ArrowDown: [1,0] }
  const delta = directions[event.key]
  if (!delta) return
  event.preventDefault()
  const merged = merges.get(letters(memory.col) + memory.row)
  function step(axis, n, d) {
    if (!d) return n
    for (let i = n + d; i > 0 && i <= axis.count; i += d)
      if (axis.offsets[i + 1] > axis.offsets[i]) return i
    return n
  }
  const row = step(rows, delta[0] > 0 && merged ? merged.bottom : memory.row, delta[0])
  const col = step(cols, delta[1] > 0 && merged ? merged.right : memory.col, delta[1])
  markSelection(row, col)
  grid.scrollTop = Math.max(rows.offsets[row + 1] - grid.clientHeight, Math.min(grid.scrollTop, rows.offsets[row]))
  grid.scrollLeft = Math.max(cols.offsets[col + 1] - grid.clientWidth, Math.min(grid.scrollLeft, cols.offsets[col]))
  draw()
}
el('zoom').onchange = () => {
  const next = Number(el('zoom').value), ratio = next / scale
  const x = grid.scrollLeft * ratio, y = grid.scrollTop * ratio
  scale = next
  plane.style.fontSize = scale * 13 + 'px'
  rebuildAxes()
  grid.scrollTo(x, y)
  draw()
}
el('print-view').onclick = event => {
  let frame = el('print-frame')
  if (!frame) {
    frame = document.createElement('iframe')
    frame.id = 'print-frame'
    frame.title = 'Version imprimable du classeur'
    frame.src = '../print/reader/index.html'
    frame.hidden = true
    document.body.append(frame)
  }
  frame.hidden = !frame.hidden
  event.currentTarget.textContent = frame.hidden ? 'Vue imprimable' : 'Retour à la grille'
  event.currentTarget.setAttribute('aria-pressed', String(!frame.hidden))
  el('sheet').inert = el('tabs').inert = !frame.hidden
  el('zoom').disabled = !frame.hidden
}
function openSheet(next) {
  if (sheet) { memory.x = grid.scrollLeft / scale; memory.y = grid.scrollTop / scale }
  sheet = next
  if (!memories.has(next.id)) {
    const model = next.model
    const areas = next.getTables().map(t => range(t.model.autoFilterRef)).filter(Boolean)
    const auto = range(next.autoFilter)
    if (auto) areas.push(auto)
    const merged = new Map((model.merges ?? []).map(ref => [ref.split(':')[0], range(ref)]))
    memories.set(next.id, { row: 1, col: 1, x: 0, y: 0, filters: new Map(), areas, merged })
  }
  memory = memories.get(next.id)
  ranges = memory.areas
  merges = memory.merged
  rebuildAxes()
  markSelection(memory.row, memory.col)
  grid.scrollTo(memory.x * scale, memory.y * scale)
  el('sheet').setAttribute('aria-label', sheet.name)
  for (const button of el('tabs').children) {
    const active = Number(button.value) === sheet.id
    button.setAttribute('aria-selected', active)
    button.tabIndex = active ? 0 : -1
    if (active) button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  draw()
}
try {
  const response = await fetch('../file')
  if (!response.ok) throw Error()
  await book.xlsx.load(await response.arrayBuffer())
  const sheets = book.worksheets.filter(s => s.state !== 'hidden' && s.state !== 'veryHidden')
  if (!sheets.length) throw Error()
  theme = readTheme()
  for (const s of sheets) {
    const button = document.createElement('button')
    button.value = s.id
    button.textContent = s.name
    button.setAttribute('role', 'tab')
    button.setAttribute('aria-controls', 'sheet')
    button.onclick = () => openSheet(s)
    el('tabs').append(button)
  }
  el('tabs').onkeydown = event => {
    const i = sheets.indexOf(sheet)
    const next = { ArrowLeft: (i + sheets.length - 1) % sheets.length, ArrowRight: (i + 1) % sheets.length, Home: 0, End: sheets.length - 1 }[event.key]
    if (next !== undefined) { event.preventDefault(); openSheet(sheets[next]); el('tabs').children[next].focus() }
  }
  openSheet(sheets[0])
  el('status').hidden = true
} catch {
  el('status').setAttribute('role', 'alert')
  el('status').textContent = 'Impossible de lire ce classeur. Il peut être endommagé ou protégé par un mot de passe.'
}
