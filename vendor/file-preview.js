// SWAN Lab Unified Offline Inline Document & 3D Preview Engine
// Supports: PDF, DOCX, XLSX, PPTX, CSV/TSV, IPYNB, Markdown, STL/OBJ 3D, Code/Text, ZIP

const CODE_EXTS = new Set([
  'txt','log','json','yaml','yml','toml','xml','tex','bib','py','c','cpp','cc','cxx','h','hpp',
  'js','mjs','cjs','ts','tsx','jsx','rs','go','java','kt','swift','sh','bash','zsh','css','scss',
  'html','htm','sql','urdf','xacro','cmake','ini','cfg','conf','r','m','jl','env','gitignore'
])

const CODE_LABELS = {
  txt:'TEXT',log:'LOG',json:'JSON',yaml:'YAML',yml:'YAML',toml:'TOML',xml:'XML',tex:'LaTeX',bib:'BibTeX',
  py:'Python',c:'C',cpp:'C++',cc:'C++',cxx:'C++',h:'C/C++',hpp:'C++',js:'JavaScript',mjs:'JS',cjs:'JS',
  ts:'TypeScript',tsx:'TSX',jsx:'JSX',rs:'Rust',go:'Go',java:'Java',kt:'Kotlin',swift:'Swift',
  sh:'Shell',bash:'Bash',zsh:'Zsh',css:'CSS',scss:'SCSS',html:'HTML',htm:'HTML',sql:'SQL',
  urdf:'URDF',xacro:'XACRO',cmake:'CMake',ini:'INI',cfg:'CFG',conf:'CONF',r:'R',m:'MATLAB',jl:'Julia'
}

export function fileExt(name = '') {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]{1,10})$/)
  return m ? m[1] : ''
}

export function previewKind(name = '') {
  const ext = fileExt(name)
  if (!ext) return null
  if (ext === 'pdf') return 'pdf'
  if (ext === 'docx') return 'docx'
  if (ext === 'xlsx') return 'xlsx'
  if (ext === 'pptx') return 'pptx'
  if (ext === 'csv' || ext === 'tsv') return 'csv'
  if (ext === 'ipynb') return 'ipynb'
  if (ext === 'md' || ext === 'markdown') return 'md'
  if (ext === 'stl' || ext === 'obj') return 'model3d'
  if (ext === 'zip') return 'zip'
  if (CODE_EXTS.has(ext)) return 'code'
  return null
}

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return ''
  return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB'
}

function smartDecode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes)
    } catch {
      return new TextDecoder('utf-8').decode(bytes)
    }
  }
}

let pdfjsPromise, mammothPromise, fflatePromise

function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(new URL('./pdf.min.mjs', import.meta.url).href).then(mod => {
      mod.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href
      return mod
    })
  }
  return pdfjsPromise
}

function loadMammoth() {
  if (globalThis.mammoth) return Promise.resolve(globalThis.mammoth)
  if (!mammothPromise) {
    mammothPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = new URL('./mammoth.browser.min.js', import.meta.url).href
      s.onload = () => globalThis.mammoth ? resolve(globalThis.mammoth) : reject(Error('DOCX 渲染器加载失败'))
      s.onerror = () => reject(Error('DOCX 渲染器加载失败'))
      document.head.append(s)
    })
  }
  return mammothPromise
}

function loadFflate() {
  if (!fflatePromise) {
    fflatePromise = import(new URL('./fflate.min.mjs', import.meta.url).href)
  }
  return fflatePromise
}

function sanitizeRichHtml(html) {
  if (!globalThis.DOMPurify) return ''
  return globalThis.DOMPurify.sanitize(html, {
    ALLOWED_TAGS: 'p h1 h2 h3 h4 h5 h6 hr table thead tbody tfoot tr th td strong em b i u s del a blockquote ol ul li code pre br img span div sub sup input'.split(' '),
    ALLOWED_ATTR: ['href', 'src', 'alt', 'width', 'height', 'colspan', 'rowspan', 'type', 'checked', 'disabled', 'class', 'target', 'rel']
  })
}

// ----------------------------------------------------------------------------
// Lightweight Markdown -> Safe HTML (used by .md and .ipynb markdown cells)
// ----------------------------------------------------------------------------
function inlineMdToHtml(text) {
  let s = escapeHtml(text)
  const codes = []
  s = s.replace(/`([^`\n]+)`/g, (_, c) => {
    codes.push('<code>' + c + '</code>')
    return '\u0000CODE' + (codes.length - 1) + '\u0000'
  })
  s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+|data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[a-zA-Z0-9+/=]+)\)/g, '<img src="$2" alt="$1">')
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>')
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codes[Number(i)])
  return s
}

function markdownToSafeHtml(md = '') {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }

    // Fenced code block
    const fence = line.match(/^(`{3,}|~{3,})\s*([a-zA-Z0-9_+-]*)\s*$/)
    if (fence) {
      const mark = fence[1], lang = fence[2]
      const buf = []
      i++
      while (i < lines.length && !lines[i].startsWith(mark)) { buf.push(lines[i]); i++ }
      if (i < lines.length) i++
      out.push(`<pre class="docCodeBlock"><code>${escapeHtml(buf.join('\n'))}</code></pre>`)
      continue
    }

    // Heading
    const h = line.match(/^(#{1,6})\s+(.+)$/)
    if (h) {
      const lvl = h[1].length
      out.push(`<h${lvl}>${inlineMdToHtml(h[2].trim())}</h${lvl}>`)
      i++; continue
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr>'); i++; continue
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
      const splitRow = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
      const head = splitRow(line)
      i += 2
      const rows = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i])); i++
      }
      out.push(
        '<div class="docTableWrap"><table class="docTable"><thead><tr>' +
        head.map(c => `<th>${inlineMdToHtml(c)}</th>`).join('') +
        '</tr></thead><tbody>' +
        rows.map(r => '<tr>' + head.map((_, k) => `<td>${inlineMdToHtml(r[k] || '')}</td>`).join('') + '</tr>').join('') +
        '</tbody></table></div>'
      )
      continue
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const buf = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, '')); i++
      }
      out.push(`<blockquote>${buf.map(inlineMdToHtml).join('<br>')}</blockquote>`)
      continue
    }

    // Lists
    if (/^\s*(?:[-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line)
      const tag = ordered ? 'ol' : 'ul'
      const items = []
      while (i < lines.length && /^\s*(?:[-*+]|\d+\.)\s+/.test(lines[i])) {
        let txt = lines[i].replace(/^\s*(?:[-*+]|\d+\.)\s+/, '')
        const todo = txt.match(/^\[( |x|X)\]\s+(.*)$/)
        if (todo) {
          const checked = todo[1].toLowerCase() === 'x'
          items.push(`<li class="docTodo"><input type="checkbox" disabled${checked ? ' checked' : ''}> ${inlineMdToHtml(todo[2])}</li>`)
        } else {
          items.push(`<li>${inlineMdToHtml(txt)}</li>`)
        }
        i++
      }
      out.push(`<${tag}>${items.join('')}</${tag}>`)
      continue
    }

    // Paragraph
    const p = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|~~~|\s*>|\s*(?:[-*+]|\d+\.)\s|\s*(?:-{3,}|\*{3,})\s*$)/.test(lines[i])) {
      p.push(lines[i]); i++
    }
    out.push(`<p>${inlineMdToHtml(p.join(' '))}</p>`)
  }
  return sanitizeRichHtml(out.join('\n'))
}

// ----------------------------------------------------------------------------
// 1. PDF Renderer (Mozilla PDF.js HiDPI Canvas Reader)
// ----------------------------------------------------------------------------
async function renderPdf({ bytes, stage, tools, setMeta }) {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: new URL('./cmaps/', import.meta.url).href,
    cMapPacked: true,
    useSystemFonts: true
  })
  const doc = await task.promise
  const total = doc.numPages
  let pageNum = 1
  let zoom = 1
  let lastCssScale = 1
  let fitWidth = true
  let renderTask = null
  let renderToken = 0

  setMeta(`${total} 页`)

  const desk = document.createElement('div')
  desk.className = 'docPdfDesk'
  const canvas = document.createElement('canvas')
  canvas.className = 'docPdfCanvas'
  desk.append(canvas)
  stage.replaceChildren(desk)

  const prevBtn = makeCtrlBtn('‹', '上一页')
  const pageIn = document.createElement('input')
  pageIn.type = 'number'; pageIn.min = '1'; pageIn.max = String(total); pageIn.value = '1'
  pageIn.className = 'docPageIn'; pageIn.setAttribute('aria-label', '页码')
  const pageSep = document.createElement('span')
  pageSep.className = 'docPageSep'; pageSep.textContent = `/ ${total}`
  const nextBtn = makeCtrlBtn('›', '下一页')
  const zoomOut = makeCtrlBtn('−', '缩小')
  const zoomLabel = makeCtrlBtn('适应', '恢复自适应宽度')
  zoomLabel.classList.add('docZoomBtn')
  const zoomIn = makeCtrlBtn('+', '放大')

  tools.replaceChildren(prevBtn, pageIn, pageSep, nextBtn, zoomOut, zoomLabel, zoomIn)

  async function draw() {
    const token = ++renderToken
    if (renderTask) { try { renderTask.cancel() } catch {} renderTask = null }
    const page = await doc.getPage(pageNum)
    if (token !== renderToken) return

    const avail = Math.max(260, (desk.clientWidth || stage.clientWidth || 680) - 32)
    const baseVp = page.getViewport({ scale: 1 })
    const cssScale = fitWidth ? Math.min(2.2, avail / baseVp.width) : zoom
    lastCssScale = cssScale
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    const vp = page.getViewport({ scale: cssScale * dpr })

    canvas.width = Math.max(1, Math.floor(vp.width))
    canvas.height = Math.max(1, Math.floor(vp.height))
    canvas.style.width = Math.round(vp.width / dpr) + 'px'
    canvas.style.height = Math.round(vp.height / dpr) + 'px'

    const ctx = canvas.getContext('2d', { alpha: false })
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    renderTask = page.render({ canvasContext: ctx, viewport: vp })
    try { await renderTask.promise } catch (e) { if (e?.name !== 'RenderingCancelledException') throw e }
    finally { renderTask = null }

    prevBtn.disabled = pageNum <= 1
    nextBtn.disabled = pageNum >= total
    pageIn.value = String(pageNum)
    zoomLabel.textContent = fitWidth ? '适应' : Math.round(cssScale * 100) + '%'
  }

  prevBtn.onclick = () => { if (pageNum > 1) { pageNum--; draw() } }
  nextBtn.onclick = () => { if (pageNum < total) { pageNum++; draw() } }
  pageIn.onchange = () => {
    const v = Math.max(1, Math.min(total, Math.round(Number(pageIn.value) || 1)))
    pageNum = v; draw()
  }
  pageIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); pageIn.blur(); pageIn.onchange() } }
  zoomOut.onclick = () => {
    fitWidth = false; zoom = Math.max(0.5, Number((lastCssScale - 0.2).toFixed(2))); draw()
  }
  zoomIn.onclick = () => {
    fitWidth = false; zoom = Math.min(2.6, Number((lastCssScale + 0.2).toFixed(2))); draw()
  }
  zoomLabel.onclick = () => { fitWidth = true; zoom = 1; draw() }

  let resizeTimer = 0
  const ro = new ResizeObserver(() => {
    if (!fitWidth) return
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => { if (desk.isConnected && desk.clientWidth > 100) draw().catch(() => {}) }, 120)
  })
  ro.observe(desk)

  await draw()
  return () => {
    clearTimeout(resizeTimer)
    ro.disconnect()
    if (renderTask) try { renderTask.cancel() } catch {}
    doc.destroy().catch(() => {})
  }
}

// ----------------------------------------------------------------------------
// 2. Word (.docx) Renderer (Mammoth + DOMPurify)
// ----------------------------------------------------------------------------
async function renderDocx({ bytes, stage, setMeta }) {
  const mammoth = await loadMammoth()
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const res = await mammoth.convertToHtml({ arrayBuffer: buf })
  const safe = sanitizeRichHtml(res.value || '<p>（空白文档）</p>')
  const prose = document.createElement('div')
  prose.className = 'docProse'
  prose.innerHTML = safe
  prose.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer' })
  const words = prose.textContent.trim().length
  setMeta(words ? `约 ${words} 字` : 'Word 文档')
  stage.replaceChildren(prose)
}

// ----------------------------------------------------------------------------
// 3. Excel (.xlsx) & CSV/TSV Spreadsheet Renderer
// ----------------------------------------------------------------------------
function colLettersToIndex(letters) {
  let n = 0
  for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64)
  return n - 1
}

function parseXml(bytes) {
  return new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes), 'application/xml')
}

function renderGridTable(stage, rows, { truncated = false } = {}) {
  const wrap = document.createElement('div')
  wrap.className = 'docTableWrap'
  if (!rows.length) {
    wrap.innerHTML = '<div class="docEmpty">空表格</div>'
    stage.replaceChildren(wrap)
    return
  }
  const cols = Math.min(60, Math.max(...rows.map(r => r.length), 1))
  const table = document.createElement('table')
  table.className = 'docTable'
  const thead = document.createElement('thead')
  const hr = document.createElement('tr')
  for (let c = 0; c < cols; c++) {
    const th = document.createElement('th')
    th.textContent = rows[0]?.[c] ?? ''
    hr.append(th)
  }
  thead.append(hr)
  const tbody = document.createElement('tbody')
  for (let r = 1; r < rows.length; r++) {
    const tr = document.createElement('tr')
    for (let c = 0; c < cols; c++) {
      const td = document.createElement('td')
      td.textContent = rows[r]?.[c] ?? ''
      tr.append(td)
    }
    tbody.append(tr)
  }
  table.append(thead, tbody)
  wrap.append(table)
  if (truncated) {
    const note = document.createElement('div')
    note.className = 'docTruncNote'
    note.textContent = '为保证流畅仅预览前 500 行，请点击右上角下载查看完整数据'
    wrap.append(note)
  }
  stage.replaceChildren(wrap)
}

async function renderXlsx({ bytes, stage, setMeta }) {
  const { unzipSync } = await loadFflate()
  const files = unzipSync(bytes)
  const getEntry = p => files[p.replace(/^\/+/, '')]

  // Shared strings
  const sst = []
  if (getEntry('xl/sharedStrings.xml')) {
    const doc = parseXml(getEntry('xl/sharedStrings.xml'))
    for (const si of doc.getElementsByTagName('si')) {
      sst.push([...si.getElementsByTagName('t')].map(t => t.textContent || '').join(''))
    }
  }

  // Workbook sheets & rels
  const wbBytes = getEntry('xl/workbook.xml')
  if (!wbBytes) throw Error('无法解析 Excel 工作簿')
  const wbDoc = parseXml(wbBytes)
  const relsMap = new Map()
  if (getEntry('xl/_rels/workbook.xml.rels')) {
    const rDoc = parseXml(getEntry('xl/_rels/workbook.xml.rels'))
    for (const rel of rDoc.getElementsByTagName('Relationship')) {
      const id = rel.getAttribute('Id'), target = rel.getAttribute('Target') || ''
      if (id && target) relsMap.set(id, target.startsWith('/') ? target.slice(1) : target.startsWith('xl/') ? target : 'xl/' + target.replace(/^\.\//, ''))
    }
  }

  const sheets = []
  const sheetNodes = [...wbDoc.getElementsByTagName('sheet')]
  sheetNodes.forEach((sn, idx) => {
    const name = sn.getAttribute('name') || `Sheet${idx + 1}`
    const rId = sn.getAttribute('r:id') || sn.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const target = relsMap.get(rId) || `xl/worksheets/sheet${idx + 1}.xml`
    if (getEntry(target)) sheets.push({ name, target })
  })
  if (!sheets.length) throw Error('工作簿中没有可预览的工作表')

  function parseSheet(target) {
    const doc = parseXml(getEntry(target))
    const rows = []
    let truncated = false
    for (const rowEl of doc.getElementsByTagName('row')) {
      if (rows.length >= 500) { truncated = true; break }
      const row = []
      let autoCol = 0
      for (const c of rowEl.getElementsByTagName('c')) {
        const ref = c.getAttribute('r') || ''
        const colM = ref.match(/^([A-Z]+)/i)
        const colIdx = colM ? colLettersToIndex(colM[1].toUpperCase()) : autoCol
        autoCol = colIdx + 1
        if (colIdx >= 60) continue
        const t = c.getAttribute('t') || ''
        let val = ''
        if (t === 's') {
          const v = c.getElementsByTagName('v')[0]?.textContent
          val = sst[Number(v)] ?? ''
        } else if (t === 'inlineStr') {
          val = [...c.getElementsByTagName('t')].map(n => n.textContent || '').join('')
        } else if (t === 'b') {
          val = c.getElementsByTagName('v')[0]?.textContent === '1' ? 'TRUE' : 'FALSE'
        } else {
          val = c.getElementsByTagName('v')[0]?.textContent ?? ''
        }
        row[colIdx] = val
      }
      if (row.some(cell => cell !== undefined && cell !== '')) rows.push(row)
    }
    return { rows, truncated }
  }

  let active = 0
  const shell = document.createElement('div')
  shell.className = 'docSheetShell'
  const tabBar = document.createElement('div')
  tabBar.className = 'docTabs'
  const gridHost = document.createElement('div')
  gridHost.className = 'docSheetBody'
  if (sheets.length > 1) shell.append(tabBar)
  shell.append(gridHost)
  stage.replaceChildren(shell)

  function showSheet(idx) {
    active = idx
    const { rows, truncated } = parseSheet(sheets[idx].target)
    const maxCols = rows.length ? Math.max(...rows.map(r => r.length)) : 0
    setMeta(`${sheets.length} 个工作表 · ${rows.length} 行 × ${maxCols} 列`)
    renderGridTable(gridHost, rows, { truncated })
    ;[...tabBar.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)))
  }

  sheets.forEach((sh, i) => {
    const b = document.createElement('button')
    b.type = 'button'; b.textContent = sh.name
    b.setAttribute('aria-pressed', String(i === 0))
    b.onclick = () => showSheet(i)
    tabBar.append(b)
  })
  showSheet(0)
}

function parseCsvText(text, delim) {
  const rows = []
  let row = [], cell = '', inQuotes = false, truncated = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++ }
      else if (ch === '"') inQuotes = false
      else cell += ch
    } else {
      if (ch === '"') inQuotes = true
      else if (ch === delim) { row.push(cell); cell = '' }
      else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && next === '\n') i++
        row.push(cell); cell = ''
        if (row.some(x => x !== '')) rows.push(row)
        row = []
        if (rows.length >= 500) { truncated = true; break }
      } else cell += ch
    }
  }
  if (!truncated && (cell !== '' || row.length)) {
    row.push(cell)
    if (row.some(x => x !== '')) rows.push(row)
  }
  return { rows, truncated }
}

async function renderCsv({ bytes, name, stage, setMeta }) {
  const text = smartDecode(bytes).replace(/^\uFEFF/, '')
  const delim = fileExt(name) === 'tsv' ? '\t' : ','
  const { rows, truncated } = parseCsvText(text, delim)
  const cols = rows.length ? Math.max(...rows.map(r => r.length)) : 0
  setMeta(`${rows.length}${truncated ? '+' : ''} 行 × ${cols} 列`)
  renderGridTable(stage, rows, { truncated })
}

// ----------------------------------------------------------------------------
// 4. PowerPoint (.pptx) Slide Deck Reader
// ----------------------------------------------------------------------------
async function renderPptx({ bytes, stage, tools, setMeta }) {
  const { unzipSync } = await loadFflate()
  const files = unzipSync(bytes)
  const getEntry = p => files[p.replace(/^\/+/, '')]

  // Determine ordered slides from presentation.xml + rels
  const rels = new Map()
  if (getEntry('ppt/_rels/presentation.xml.rels')) {
    const rDoc = parseXml(getEntry('ppt/_rels/presentation.xml.rels'))
    for (const rel of rDoc.getElementsByTagName('Relationship')) {
      const id = rel.getAttribute('Id'), t = rel.getAttribute('Target') || ''
      if (id && t) rels.set(id, t.startsWith('/') ? t.slice(1) : t.startsWith('ppt/') ? t : 'ppt/' + t.replace(/^\.\//, ''))
    }
  }
  let slidePaths = []
  if (getEntry('ppt/presentation.xml')) {
    const pDoc = parseXml(getEntry('ppt/presentation.xml'))
    for (const sld of pDoc.getElementsByTagName('p:sldId')) {
      const rId = sld.getAttribute('r:id') || sld.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
      const p = rels.get(rId)
      if (p && getEntry(p)) slidePaths.push(p)
    }
  }
  if (!slidePaths.length) {
    slidePaths = Object.keys(files).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/(\d+)/)[1]) - Number(b.match(/(\d+)/)[1]))
  }
  if (!slidePaths.length) throw Error('未检测到可预览的幻灯片')

  const blobUrls = []
  const mimeByExt = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' }

  const slides = slidePaths.map((sp, idx) => {
    const doc = parseXml(getEntry(sp))
    const slideRelsPath = sp.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels'
    const sRels = new Map()
    if (getEntry(slideRelsPath)) {
      const srDoc = parseXml(getEntry(slideRelsPath))
      for (const rel of srDoc.getElementsByTagName('Relationship')) {
        const id = rel.getAttribute('Id'), t = rel.getAttribute('Target') || ''
        if (id && t) sRels.set(id, t.replace(/^\.\.\//, 'ppt/').replace(/^\/+/, ''))
      }
    }

    let title = ''
    const blocks = []
    for (const spEl of doc.getElementsByTagName('p:sp')) {
      const phType = spEl.getElementsByTagName('p:ph')[0]?.getAttribute('type') || ''
      const isTitle = phType === 'title' || phType === 'ctrTitle'
      const paras = []
      for (const pEl of spEl.getElementsByTagName('a:p')) {
        const text = [...pEl.getElementsByTagName('a:t')].map(t => t.textContent || '').join('').trim()
        if (!text) continue
        const lvl = Number(pEl.getElementsByTagName('a:pPr')[0]?.getAttribute('lvl') || 0)
        paras.push({ text, lvl })
      }
      if (!paras.length) continue
      if (isTitle && !title) title = paras.map(p => p.text).join(' ')
      else blocks.push(paras)
    }

    const tables = [...doc.getElementsByTagName('a:tbl')].map(tbl =>
      [...tbl.getElementsByTagName('a:tr')].map(tr =>
        [...tr.getElementsByTagName('a:tc')].map(tc =>
          [...tc.getElementsByTagName('a:t')].map(t => t.textContent || '').join('').trim()
        )
      )
    )

    const images = []
    for (const blip of doc.getElementsByTagName('a:blip')) {
      const rId = blip.getAttribute('r:embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')
      const target = sRels.get(rId)
      const imgBytes = target && getEntry(target)
      if (!imgBytes) continue
      const ext = fileExt(target)
      const mime = mimeByExt[ext]
      if (!mime) continue
      if (ext === 'svg') continue // avoid raw unsanitized svg blobs from untrusted pptx
      const url = URL.createObjectURL(new Blob([imgBytes], { type: mime }))
      blobUrls.push(url)
      images.push(url)
    }

    return { num: idx + 1, title, blocks, tables, images }
  })

  setMeta(`${slides.length} 页幻灯片`)
  let cur = 0

  const prevBtn = makeCtrlBtn('‹', '上一页')
  const counter = document.createElement('span')
  counter.className = 'docPageSep'
  const nextBtn = makeCtrlBtn('›', '下一页')
  tools.replaceChildren(prevBtn, counter, nextBtn)

  function drawSlide() {
    const s = slides[cur]
    counter.textContent = `${cur + 1} / ${slides.length}`
    prevBtn.disabled = cur <= 0
    nextBtn.disabled = cur >= slides.length - 1

    const card = document.createElement('div')
    card.className = 'docSlide'
    const numTag = document.createElement('span')
    numTag.className = 'docSlideNum'; numTag.textContent = `Slide ${s.num}`
    card.append(numTag)
    if (s.title) {
      const h = document.createElement('h3')
      h.textContent = s.title
      card.append(h)
    }
    for (const grp of s.blocks) {
      const ul = document.createElement('ul')
      ul.className = 'docSlideList'
      for (const p of grp) {
        const li = document.createElement('li')
        li.style.setProperty('--lvl', String(Math.min(4, p.lvl)))
        li.textContent = p.text
        ul.append(li)
      }
      card.append(ul)
    }
    for (const rows of s.tables) {
      const host = document.createElement('div')
      renderGridTable(host, rows)
      card.append(host)
    }
    if (s.images.length) {
      const gallery = document.createElement('div')
      gallery.className = 'docSlideGallery'
      for (const url of s.images) {
        const img = document.createElement('img')
        img.src = url; img.alt = `Slide ${s.num}`
        gallery.append(img)
      }
      card.append(gallery)
    }
    if (!s.title && !s.blocks.length && !s.tables.length && !s.images.length) {
      const empty = document.createElement('div')
      empty.className = 'docEmpty'; empty.textContent = '（纯图形或空白页）'
      card.append(empty)
    }
    const desk = document.createElement('div')
    desk.className = 'docSlideDesk'
    desk.append(card)
    stage.replaceChildren(desk)
  }

  prevBtn.onclick = () => { if (cur > 0) { cur--; drawSlide() } }
  nextBtn.onclick = () => { if (cur < slides.length - 1) { cur++; drawSlide() } }
  drawSlide()
  return () => { for (const u of blobUrls) URL.revokeObjectURL(u) }
}

// ----------------------------------------------------------------------------
// 5. Jupyter Notebook (.ipynb) Renderer
// ----------------------------------------------------------------------------
async function renderIpynb({ bytes, stage, setMeta }) {
  const nb = JSON.parse(smartDecode(bytes))
  const cells = Array.isArray(nb.cells) ? nb.cells : []
  const kernel = nb.metadata?.kernelspec?.display_name || nb.metadata?.language_info?.name || 'Notebook'
  setMeta(`${kernel} · ${cells.length} 个单元`)

  const wrap = document.createElement('div')
  wrap.className = 'docNb'
  const toStr = v => Array.isArray(v) ? v.join('') : String(v ?? '')

  for (const cell of cells.slice(0, 200)) {
    const src = toStr(cell.source)
    if (cell.cell_type === 'markdown') {
      const mdBox = document.createElement('div')
      mdBox.className = 'docNbMd docProse'
      mdBox.innerHTML = markdownToSafeHtml(src)
      wrap.append(mdBox)
      continue
    }
    if (cell.cell_type === 'code') {
      const box = document.createElement('div')
      box.className = 'docNbCell'
      const tag = document.createElement('div')
      tag.className = 'docNbPrompt'
      tag.textContent = `In [${cell.execution_count ?? ' '}]`
      const pre = document.createElement('pre')
      pre.className = 'docCodeBlock'
      pre.textContent = src
      box.append(tag, pre)

      const outputs = Array.isArray(cell.outputs) ? cell.outputs : []
      for (const out of outputs) {
        if (out.output_type === 'stream') {
          const st = document.createElement('pre')
          st.className = 'docNbOut' + (out.name === 'stderr' ? ' isErr' : '')
          st.textContent = toStr(out.text).slice(0, 12000)
          box.append(st)
        } else if (out.output_type === 'error') {
          const er = document.createElement('pre')
          er.className = 'docNbOut isErr'
          const tb = (Array.isArray(out.traceback) ? out.traceback.join('\n') : `${out.ename}: ${out.evalue}`).replace(/\x1b\[[0-9;]*m/g, '')
          er.textContent = tb.slice(0, 8000)
          box.append(er)
        } else if (out.data) {
          if (out.data['image/png'] || out.data['image/jpeg']) {
            const mime = out.data['image/png'] ? 'image/png' : 'image/jpeg'
            const b64 = toStr(out.data[mime]).replace(/\s+/g, '')
            if (/^[A-Za-z0-9+/=]+$/.test(b64)) {
              const img = document.createElement('img')
              img.className = 'docNbImg'
              img.src = `data:${mime};base64,${b64}`
              img.alt = 'Notebook output'
              box.append(img)
            }
          } else if (out.data['text/plain']) {
            const tp = document.createElement('pre')
            tp.className = 'docNbOut'
            tp.textContent = toStr(out.data['text/plain']).slice(0, 12000)
            box.append(tp)
          }
        }
      }
      wrap.append(box)
    }
  }
  stage.replaceChildren(wrap)
}

// ----------------------------------------------------------------------------
// 6. Markdown (.md) Renderer with Rendered / Source toggle
// ----------------------------------------------------------------------------
async function renderMarkdown({ bytes, stage, tools, setMeta }) {
  const raw = smartDecode(bytes).replace(/^\uFEFF/, '')
  const lines = raw.split(/\r?\n/).length
  setMeta(`${lines} 行 Markdown`)
  let mode = 'rendered'
  const toggleBtn = makeCtrlBtn('源码', '切换渲染 / 源码')
  toggleBtn.classList.add('docZoomBtn')
  const copyBtn = makeCtrlBtn('复制', '复制源码')
  copyBtn.classList.add('docZoomBtn')
  tools.replaceChildren(toggleBtn, copyBtn)

  function draw() {
    if (mode === 'rendered') {
      const prose = document.createElement('div')
      prose.className = 'docProse'
      prose.innerHTML = markdownToSafeHtml(raw)
      prose.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer' })
      stage.replaceChildren(prose)
      toggleBtn.textContent = '源码'
    } else {
      renderNumberedCode(stage, raw)
      toggleBtn.textContent = '渲染'
    }
  }
  toggleBtn.onclick = () => { mode = mode === 'rendered' ? 'raw' : 'rendered'; draw() }
  copyBtn.onclick = async () => {
    try { await navigator.clipboard.writeText(raw); copyBtn.textContent = '已复制'; setTimeout(() => { copyBtn.textContent = '复制' }, 1400) } catch {}
  }
  draw()
}

// ----------------------------------------------------------------------------
// 7. Code & Text Renderer (Line-numbered + Copy)
// ----------------------------------------------------------------------------
function renderNumberedCode(stage, raw) {
  const MAX = 220000
  const truncated = raw.length > MAX
  const text = truncated ? raw.slice(0, MAX) : raw
  const lines = text.split(/\r?\n/)
  const wrap = document.createElement('div')
  wrap.className = 'docCodeWrap'
  const ol = document.createElement('ol')
  ol.className = 'docCodeLines'
  const frag = document.createDocumentFragment()
  for (const l of lines) {
    const li = document.createElement('li')
    li.textContent = l || ' '
    frag.append(li)
  }
  ol.append(frag)
  wrap.append(ol)
  if (truncated) {
    const note = document.createElement('div')
    note.className = 'docTruncNote'
    note.textContent = '文件较大，仅展示前 220 KB 内容，请下载查看完整文件'
    wrap.append(note)
  }
  stage.replaceChildren(wrap)
}

async function renderCode({ bytes, name, stage, tools, setMeta }) {
  const ext = fileExt(name)
  let raw = smartDecode(bytes).replace(/^\uFEFF/, '')
  if (ext === 'json' && raw.length < 150000) {
    try { raw = JSON.stringify(JSON.parse(raw), null, 2) } catch {}
  }
  const lineCount = raw.split(/\r?\n/).length
  setMeta(`${CODE_LABELS[ext] || ext.toUpperCase()} · ${lineCount} 行`)

  const copyBtn = makeCtrlBtn('复制', '复制全部文本')
  copyBtn.classList.add('docZoomBtn')
  copyBtn.onclick = async () => {
    try { await navigator.clipboard.writeText(raw); copyBtn.textContent = '已复制'; setTimeout(() => { copyBtn.textContent = '复制' }, 1400) } catch {}
  }
  tools.replaceChildren(copyBtn)
  renderNumberedCode(stage, raw)
}

// ----------------------------------------------------------------------------
// 8. Interactive 3D STL & OBJ Viewer (Zero-Dependency Pure WebGL + 2D Fallback)
// ----------------------------------------------------------------------------
function parseStl(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const isBinary = bytes.byteLength >= 84 && (84 + dv.getUint32(80, true) * 50 === bytes.byteLength)
  if (isBinary) {
    const count = dv.getUint32(80, true)
    const positions = new Float32Array(count * 9)
    const normals = new Float32Array(count * 9)
    let off = 84
    for (let i = 0; i < count; i++) {
      const nx = dv.getFloat32(off, true), ny = dv.getFloat32(off + 4, true), nz = dv.getFloat32(off + 8, true)
      off += 12
      const base = i * 9
      for (let v = 0; v < 3; v++) {
        positions[base + v * 3] = dv.getFloat32(off, true)
        positions[base + v * 3 + 1] = dv.getFloat32(off + 4, true)
        positions[base + v * 3 + 2] = dv.getFloat32(off + 8, true)
        off += 12
      }
      // Compute crisp face normal if file normal is zero
      let fx = nx, fy = ny, fz = nz
      if (Math.hypot(fx, fy, fz) < 1e-5) {
        const ax = positions[base + 3] - positions[base], ay = positions[base + 4] - positions[base + 1], az = positions[base + 5] - positions[base + 2]
        const bx = positions[base + 6] - positions[base], by = positions[base + 7] - positions[base + 1], bz = positions[base + 8] - positions[base + 2]
        fx = ay * bz - az * by; fy = az * bx - ax * bz; fz = ax * by - ay * bx
        const len = Math.hypot(fx, fy, fz) || 1
        fx /= len; fy /= len; fz /= len
      }
      for (let v = 0; v < 3; v++) {
        normals[base + v * 3] = fx; normals[base + v * 3 + 1] = fy; normals[base + v * 3 + 2] = fz
      }
      off += 2
    }
    return { positions, normals, triangles: count }
  }

  // ASCII STL
  const text = new TextDecoder('utf-8').decode(bytes)
  const pos = [], norm = []
  const re = /vertex\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)/g
  const verts = []
  let m
  while ((m = re.exec(text))) verts.push([Number(m[1]), Number(m[2]), Number(m[3])])
  const count = Math.floor(verts.length / 3)
  for (let i = 0; i < count; i++) {
    const a = verts[i * 3], b = verts[i * 3 + 1], c = verts[i * 3 + 2]
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len; ny /= len; nz /= len
    pos.push(...a, ...b, ...c)
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz)
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(norm), triangles: count }
}

function parseObj(bytes) {
  const text = new TextDecoder('utf-8').decode(bytes)
  const verts = []
  const pos = [], norm = []
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/)
      if (p.length >= 4) verts.push([Number(p[1]), Number(p[2]), Number(p[3])])
    } else if (line.startsWith('f ')) {
      const idx = line.slice(2).trim().split(/\s+/).map(tok => {
        const i = parseInt(tok.split('/')[0], 10)
        return i < 0 ? verts.length + i : i - 1
      }).filter(i => i >= 0 && i < verts.length)
      for (let k = 1; k + 1 < idx.length; k++) {
        const a = verts[idx[0]], b = verts[idx[k]], c = verts[idx[k + 1]]
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        const len = Math.hypot(nx, ny, nz) || 1
        nx /= len; ny /= len; nz /= len
        pos.push(...a, ...b, ...c)
        norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz)
      }
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(norm), triangles: pos.length / 9 }
}

function normalizeMesh(mesh) {
  const p = mesh.positions
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    if (p[i] < minX) minX = p[i]; if (p[i] > maxX) maxX = p[i]
    if (p[i + 1] < minY) minY = p[i + 1]; if (p[i + 1] > maxY) maxY = p[i + 1]
    if (p[i + 2] < minZ) minZ = p[i + 2]; if (p[i + 2] > maxZ) maxZ = p[i + 2]
  }
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-5)
  const scale = 1.65 / span
  for (let i = 0; i < p.length; i += 3) {
    p[i] = (p[i] - cx) * scale
    p[i + 1] = (p[i + 1] - cy) * scale
    p[i + 2] = (p[i + 2] - cz) * scale
  }
  return mesh
}

async function renderModel3d({ bytes, name, stage, tools, setMeta }) {
  const ext = fileExt(name)
  const mesh = normalizeMesh(ext === 'obj' ? parseObj(bytes) : parseStl(bytes))
  if (!mesh.triangles) throw Error('3D 模型中没有可渲染的三角面')
  setMeta(`${ext.toUpperCase()} · ${mesh.triangles.toLocaleString()} 面`)

  const wrap = document.createElement('div')
  wrap.className = 'doc3dWrap'
  const canvas = document.createElement('canvas')
  canvas.className = 'doc3dCanvas'
  const hint = document.createElement('span')
  hint.className = 'doc3dHint'
  hint.textContent = '拖动旋转 · 滚轮缩放'
  wrap.append(canvas, hint)
  stage.replaceChildren(wrap)

  const resetBtn = makeCtrlBtn('重置视角', '重置 3D 视角')
  resetBtn.classList.add('docZoomBtn')
  tools.replaceChildren(resetBtn)

  let yaw = 0.62, pitch = 0.42, dist = 3.1
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true })

  let drawFn = () => {}
  if (gl) {
    const vs = `attribute vec3 aPos,aNorm;uniform mat4 uMvp;uniform mat3 uNrm;varying vec3 vN;
      void main(){vN=normalize(uNrm*aNorm);gl_Position=uMvp*vec4(aPos,1.0);}`
    const fs = `precision mediump float;varying vec3 vN;
      void main(){vec3 n=normalize(gl_FrontFacing?vN:-vN);
      float k1=max(dot(n,normalize(vec3(.55,.72,.62))),0.0);
      float k2=max(dot(n,normalize(vec3(-.65,-.25,.45))),0.0);
      float rim=pow(1.0-max(n.z,0.0),2.2);
      vec3 col=vec3(.44,.33,.56)*.34+vec3(.96,.92,.98)*k1*.68+vec3(.78,.69,.92)*k2*.28+vec3(.95,.89,.76)*rim*.22;
      gl_FragColor=vec4(col,1.0);}`
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
    const prog = gl.createProgram()
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs))
    gl.linkProgram(prog)
    gl.useProgram(prog)

    const pBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pBuf); gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0)
    const nBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nBuf); gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW)
    const aNorm = gl.getAttribLocation(prog, 'aNorm'); gl.enableVertexAttribArray(aNorm); gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0)
    const uMvp = gl.getUniformLocation(prog, 'uMvp'), uNrm = gl.getUniformLocation(prog, 'uNrm')
    gl.enable(gl.DEPTH_TEST)

    drawFn = () => {
      const w = Math.max(240, wrap.clientWidth || 640), h = Math.max(260, wrap.clientHeight || 380)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
      // Rotation matrix R = Rx(pitch) * Ry(yaw)
      const r00 = cy, r01 = 0, r02 = sy
      const r10 = sp * sy, r11 = cp, r12 = -sp * cy
      const r20 = -cp * sy, r21 = sp, r22 = cp * cy
      const aspect = w / h, f = 1 / Math.tan(Math.PI / 7), zn = 0.05, zf = 40
      const a = f / aspect, b = f, c = (zf + zn) / (zn - zf), d = (2 * zf * zn) / (zn - zf)
      // Column-major MVP = Perspective * Translate(0,0,-dist) * R
      const mvp = new Float32Array([
        a * r00, b * r10, c * r20, -r20,
        a * r01, b * r11, c * r21, -r21,
        a * r02, b * r12, c * r22, -r22,
        0, 0, -c * dist + d, dist
      ])
      const nrm = new Float32Array([r00, r10, r20, r01, r11, r21, r02, r12, r22])
      gl.uniformMatrix4fv(uMvp, false, mvp)
      gl.uniformMatrix3fv(uNrm, false, nrm)
      gl.drawArrays(gl.TRIANGLES, 0, mesh.triangles * 3)
    }
  } else {
    // Crisp 2D Canvas shaded wireframe/painter fallback
    const ctx = canvas.getContext('2d')
    drawFn = () => {
      const w = Math.max(240, wrap.clientWidth || 640), h = Math.max(260, wrap.clientHeight || 380)
      canvas.width = w; canvas.height = h
      ctx.clearRect(0, 0, w, h)
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
      const sc = Math.min(w, h) * 0.9 / dist
      ctx.strokeStyle = '#6f4f94'; ctx.lineWidth = 0.7
      ctx.beginPath()
      const step = Math.max(1, Math.floor(mesh.triangles / 2500))
      for (let i = 0; i < mesh.triangles; i += step) {
        const base = i * 9
        const pts = []
        for (let v = 0; v < 3; v++) {
          const x = mesh.positions[base + v * 3], y = mesh.positions[base + v * 3 + 1], z = mesh.positions[base + v * 3 + 2]
          const x1 = cy * x + sy * z, z1 = -sy * x + cy * z
          const y2 = cp * y - sp * z1
          pts.push([w * 0.5 + x1 * sc, h * 0.5 - y2 * sc])
        }
        ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.closePath()
      }
      ctx.stroke()
    }
  }

  let drag = null
  canvas.onpointerdown = e => {
    e.stopPropagation()
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch }
  }
  canvas.onpointermove = e => {
    if (!drag || drag.id !== e.pointerId) return
    yaw = drag.yaw + (e.clientX - drag.x) * 0.01
    pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + (e.clientY - drag.y) * 0.01))
    drawFn()
  }
  canvas.onpointerup = canvas.onpointercancel = () => { drag = null }
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); e.stopPropagation()
    dist = Math.max(1.3, Math.min(9, dist * (1 + Math.sign(e.deltaY) * 0.1)))
    drawFn()
  }, { passive: false })
  resetBtn.onclick = () => { yaw = 0.62; pitch = 0.42; dist = 3.1; drawFn() }

  const ro = new ResizeObserver(() => { if (wrap.isConnected) drawFn() })
  ro.observe(wrap)
  requestAnimationFrame(drawFn)
  return () => ro.disconnect()
}

// ----------------------------------------------------------------------------
// 9. ZIP Archive Directory Viewer
// ----------------------------------------------------------------------------
async function renderZip({ bytes, stage, setMeta }) {
  const { unzipSync } = await loadFflate()
  const entries = Object.entries(unzipSync(bytes)).filter(([k]) => !k.startsWith('__MACOSX/') && !k.endsWith('/'))
  setMeta(`${entries.length} 个文件`)
  const list = document.createElement('div')
  list.className = 'docZipList'
  for (const [filepath, content] of entries.slice(0, 300)) {
    const row = document.createElement('div')
    row.className = 'docZipRow'
    const nameEl = document.createElement('span')
    nameEl.textContent = filepath
    const sizeEl = document.createElement('small')
    sizeEl.textContent = formatBytes(content.byteLength)
    row.append(nameEl, sizeEl)
    list.append(row)
  }
  if (entries.length > 300) {
    const note = document.createElement('div')
    note.className = 'docTruncNote'
    note.textContent = `共 ${entries.length} 个文件，已展示前 300 项`
    list.append(note)
  }
  stage.replaceChildren(list)
}

// ----------------------------------------------------------------------------
// Unified Card Hydrator + Fullscreen Modal Controller
// ----------------------------------------------------------------------------
function makeCtrlBtn(text, tip) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'docCtrlBtn'
  b.textContent = text
  b.setAttribute('aria-label', tip)
  b.dataset.tip = tip
  b.title = tip
  return b
}

function openFullscreenModal(card, titleText, toolsEl, bodyEl, onRestore) {
  const modal = document.createElement('div')
  modal.className = 'docModal'
  modal.setAttribute('role', 'dialog')
  modal.setAttribute('aria-label', '全屏预览 ' + titleText)

  const sheet = document.createElement('div')
  sheet.className = 'docModalSheet'
  const top = document.createElement('div')
  top.className = 'docModalBar'
  const title = document.createElement('strong')
  title.textContent = titleText
  const toolsSlot = document.createElement('div')
  toolsSlot.className = 'docTools'
  const closeBtn = makeCtrlBtn('×', '退出全屏')
  closeBtn.classList.add('docModalClose')
  top.append(title, toolsSlot, closeBtn)

  const contentSlot = document.createElement('div')
  contentSlot.className = 'docModalBody'
  sheet.append(top, contentSlot)
  modal.append(sheet)

  const toolsPlaceholder = document.createComment('tools')
  const bodyPlaceholder = document.createComment('body')
  toolsEl.replaceWith(toolsPlaceholder)
  bodyEl.replaceWith(bodyPlaceholder)
  toolsSlot.append(toolsEl)
  contentSlot.append(bodyEl)
  bodyEl.hidden = false

  function close() {
    document.removeEventListener('keydown', onKey)
    toolsPlaceholder.replaceWith(toolsEl)
    bodyPlaceholder.replaceWith(bodyEl)
    modal.remove()
    onRestore?.()
  }
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close() } }
  closeBtn.onclick = close
  modal.onclick = e => { if (e.target === modal) close() }
  document.addEventListener('keydown', onKey)
  document.body.append(modal)
}

export async function mountPreview({ card, name, kind, loadBytes, download, isExternalRelease }) {
  const body = card.querySelector('.docBody')
  const tools = card.querySelector('.docTools')
  const metaEl = card.querySelector('.docMeta')
  const toggleBtn = card.querySelector('[data-act="toggle"]')
  const fullBtn = card.querySelector('[data-act="full"]')
  const dlBtn = card.querySelector('[data-act="download"]')

  let cleanup = null
  let rendered = false
  let expanded = true

  const setMeta = txt => { if (metaEl) metaEl.textContent = txt }

  function setExpanded(on) {
    expanded = on
    body.hidden = !on
    card.classList.toggle('isCollapsed', !on)
    if (toggleBtn) {
      toggleBtn.textContent = on ? '收起' : '展开'
      toggleBtn.setAttribute('aria-expanded', String(on))
    }
    if (on && !rendered) startRender()
  }

  async function startRender() {
    if (rendered) return
    rendered = true
    if (isExternalRelease) {
      body.innerHTML = '<div class="docNotice">此大文件托管于 GitHub Release，请点击右上角下载查看。</div>'
      return
    }
    body.innerHTML = '<div class="docLoading">正在渲染预览…</div>'
    try {
      const bytes = await loadBytes()
      const ctx = { bytes, name, stage: body, tools, setMeta }
      if (kind === 'pdf') cleanup = await renderPdf(ctx)
      else if (kind === 'docx') cleanup = await renderDocx(ctx)
      else if (kind === 'xlsx') cleanup = await renderXlsx(ctx)
      else if (kind === 'pptx') cleanup = await renderPptx(ctx)
      else if (kind === 'csv') cleanup = await renderCsv(ctx)
      else if (kind === 'ipynb') cleanup = await renderIpynb(ctx)
      else if (kind === 'md') cleanup = await renderMarkdown(ctx)
      else if (kind === 'model3d') cleanup = await renderModel3d(ctx)
      else if (kind === 'zip') cleanup = await renderZip(ctx)
      else if (kind === 'code') cleanup = await renderCode(ctx)
    } catch (e) {
      rendered = false
      body.innerHTML = ''
      const err = document.createElement('div')
      err.className = 'docNotice'
      err.textContent = '无法预览此文件（' + (e?.message || '格式不受支持') + '），可点击右上角下载查看。'
      body.append(err)
    }
  }

  if (toggleBtn) toggleBtn.onclick = e => { e.preventDefault(); e.stopPropagation(); setExpanded(!expanded) }
  if (fullBtn) fullBtn.onclick = e => {
    e.preventDefault(); e.stopPropagation()
    if (!rendered) startRender()
    const wasCollapsed = !expanded
    openFullscreenModal(card, name, tools, body, () => {
      if (wasCollapsed) setExpanded(false)
    })
  }
  if (dlBtn) dlBtn.onclick = e => { e.preventDefault(); e.stopPropagation(); download() }

  // Auto-cleanup when card leaves DOM
  const mo = new MutationObserver(() => {
    if (!card.isConnected) {
      mo.disconnect()
      if (typeof cleanup === 'function') cleanup()
    }
  })
  mo.observe(document.body, { childList: true, subtree: true })

  // Default expanded right on drop / article load!
  setExpanded(true)
}
