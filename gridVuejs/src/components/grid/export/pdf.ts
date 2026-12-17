// Writes the grid's rows as a PDF table with no external library. It uses the standard Helvetica fonts,
// which every PDF reader has, so text stays selectable and files stay small. Those fonts cover Latin
// characters (WinAnsi): anything else is printed as "?".
import { downloadFile } from './download'
import { textWidth } from './helvetica'
import { displayText, type ExportTable } from './table'

const A4_WIDTH = 595.28
const A4_HEIGHT = 841.89
const MARGIN = 32
const FONT_SIZE = 8.5
const FOOTER_FONT_SIZE = 7.5
const HEADER_HEIGHT = 20
const ROW_HEIGHT = 15
const FOOTER_HEIGHT = 18
const PADDING = 5
const MIN_COLUMN_WIDTH = 28
const CAP_HEIGHT = 0.718 // Helvetica, in em: used to center text vertically
const ELLIPSIS = '\u0085' // "…" in WinAnsi

// The grid's colors
const HEADER_FILL = '0.890 0.898 0.945 rg' // #e3e5f1
const HEADER_TEXT = '0.078 0.475 0.788 rg' // #1479c9
const STRIPE_FILL = '0.933 0.941 0.973 rg' // #eef0f8
const BODY_TEXT = '0.067 g' // #111111
const BORDER = '0.820 0.835 0.894 RG' // #d1d5e4
const FOOTER_TEXT = '0.45 g'

// Unicode characters with a WinAnsi code between 0x80 and 0x9F
const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
}

export async function exportToPdf(table: ExportTable): Promise<void> {
  downloadFile(await createPdf(table), `${table.fileName}.pdf`, 'application/pdf')
}

export async function createPdf(table: ExportTable, now = new Date()): Promise<Uint8Array<ArrayBuffer>> {
  const headers = table.columns.map((column) => toWinAnsi(column.title))
  const body = table.rows.map((row) => table.columns.map((column) => toWinAnsi(displayText(column, row))))
  const rightAligned = table.columns.map((column) => {
    const values = table.rows.map((row) => row[column.field]).filter((v) => v !== null && v !== undefined && v !== '')
    return values.length > 0 && values.every((value) => typeof value === 'number')
  })

  // Each column wants its widest text plus padding
  const wanted = headers.map((header) => textWidth(header, true, FONT_SIZE))
  for (const cells of body) {
    cells.forEach((text, i) => {
      wanted[i] = Math.max(wanted[i]!, textWidth(text, false, FONT_SIZE))
    })
  }
  const natural = wanted.map((width) => Math.max(MIN_COLUMN_WIDTH, width + 2 * PADDING))

  // Portrait when the table fits, landscape otherwise
  const landscape = sum(natural) > A4_WIDTH - 2 * MARGIN
  const pageWidth = landscape ? A4_HEIGHT : A4_WIDTH
  const pageHeight = landscape ? A4_WIDTH : A4_HEIGHT
  const widths = fitWidths(natural, pageWidth - 2 * MARGIN)

  const rowsPerPage = Math.max(
    1,
    Math.floor((pageHeight - 2 * MARGIN - FOOTER_HEIGHT - HEADER_HEIGHT) / ROW_HEIGHT),
  )
  const pageCount = Math.max(1, Math.ceil(body.length / rowsPerPage))
  const layout = { pageWidth, pageHeight, widths, rightAligned }

  const pages: string[] = []
  for (let page = 0; page < pageCount; page++) {
    const rows = body.slice(page * rowsPerPage, (page + 1) * rowsPerPage)
    pages.push(pageContent(headers, rows, layout, `Page ${page + 1} of ${pageCount}`))
  }

  const streams = await Promise.all(pages.map(compress))
  return toBytes(assemble(streams, pageWidth, pageHeight, toWinAnsi(table.fileName), now))
}

interface PageStream {
  /** One character per byte */
  data: string
  deflated: boolean
}

/** Deflates a page's drawing commands (PDF FlateDecode) when the browser supports CompressionStream */
async function compress(content: string): Promise<PageStream> {
  if (typeof CompressionStream === 'undefined') return { data: content, deflated: false }
  try {
    const stream = new Blob([toBytes(content)]).stream().pipeThrough(new CompressionStream('deflate'))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    let data = ''
    for (let i = 0; i < bytes.length; i += 0x8000) {
      data += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    }
    return { data, deflated: true }
  } catch {
    return { data: content, deflated: false }
  }
}

interface Layout {
  pageWidth: number
  pageHeight: number
  widths: number[]
  rightAligned: boolean[]
}

function pageContent(headers: string[], rows: string[][], layout: Layout, footer: string): string {
  const { pageWidth, pageHeight, widths } = layout
  const tableWidth = sum(widths)
  const left = MARGIN
  const top = pageHeight - MARGIN
  const headerBottom = top - HEADER_HEIGHT
  const tableBottom = headerBottom - rows.length * ROW_HEIGHT
  const ops: string[] = []

  // Header background and striped rows
  ops.push(HEADER_FILL, `${n(left)} ${n(headerBottom)} ${n(tableWidth)} ${HEADER_HEIGHT} re f`)
  rows.forEach((_, r) => {
    if (r % 2 === 1) {
      const y = headerBottom - (r + 1) * ROW_HEIGHT
      ops.push(STRIPE_FILL, `${n(left)} ${n(y)} ${n(tableWidth)} ${ROW_HEIGHT} re f`)
    }
  })

  // Outer border and the line under the header
  ops.push(
    BORDER,
    '0.5 w',
    `${n(left)} ${n(tableBottom)} ${n(tableWidth)} ${n(top - tableBottom)} re S`,
    `${n(left)} ${n(headerBottom)} m ${n(left + tableWidth)} ${n(headerBottom)} l S`,
  )

  ops.push('BT')
  ops.push(`/F2 ${FONT_SIZE} Tf`, HEADER_TEXT)
  writeRow(ops, headers, headerBottom, HEADER_HEIGHT, layout, true)
  ops.push(`/F1 ${FONT_SIZE} Tf`, BODY_TEXT)
  rows.forEach((cells, r) => {
    writeRow(ops, cells, headerBottom - (r + 1) * ROW_HEIGHT, ROW_HEIGHT, layout, false)
  })

  ops.push(`/F1 ${FOOTER_FONT_SIZE} Tf`, FOOTER_TEXT)
  const footerX = pageWidth - MARGIN - textWidth(footer, false, FOOTER_FONT_SIZE)
  ops.push(`1 0 0 1 ${n(footerX)} ${n(MARGIN)} Tm (${escapePdfText(footer)}) Tj`)
  ops.push('ET')

  return ops.join('\n')
}

function writeRow(
  ops: string[],
  cells: string[],
  bottom: number,
  height: number,
  layout: Layout,
  bold: boolean,
): void {
  const baseline = bottom + (height - FONT_SIZE * CAP_HEIGHT) / 2
  let x = MARGIN
  cells.forEach((cell, i) => {
    const width = layout.widths[i]!
    const text = fitText(cell, width - 2 * PADDING, bold)
    if (text) {
      const textX = layout.rightAligned[i]
        ? x + width - PADDING - textWidth(text, bold, FONT_SIZE)
        : x + PADDING
      ops.push(`1 0 0 1 ${n(textX)} ${n(baseline)} Tm (${escapePdfText(text)}) Tj`)
    }
    x += width
  })
}

/** Fills the page width: widens every column in proportion, or shrinks the widest ones until they fit. */
function fitWidths(natural: number[], available: number): number[] {
  const total = sum(natural)
  if (total <= available) return natural.map((width) => (width * available) / total)

  // Columns narrower than an even share keep their width; the others share what is left
  const sorted = [...natural].sort((a, b) => a - b)
  let remaining = available
  let count = natural.length
  let cap = available / count
  for (const width of sorted) {
    cap = remaining / count
    if (width > cap) break
    remaining -= width
    count--
  }
  return natural.map((width) => Math.min(width, cap))
}

/** Cuts text that is too wide and ends it with "…" */
function fitText(text: string, availableWidth: number, bold: boolean): string {
  // A little slack, so a column sized for its text is not cut by floating-point rounding
  const maxWidth = availableWidth + 0.01
  if (textWidth(text, bold, FONT_SIZE) <= maxWidth) return text
  let low = 0
  let high = text.length
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (textWidth(text.slice(0, middle) + ELLIPSIS, bold, FONT_SIZE) <= maxWidth) low = middle
    else high = middle - 1
  }
  if (low === 0) return textWidth(ELLIPSIS, bold, FONT_SIZE) <= maxWidth ? ELLIPSIS : ''
  return text.slice(0, low).trimEnd() + ELLIPSIS
}

/** One character per WinAnsi byte; characters the standard fonts don't have become "?" */
function toWinAnsi(text: string): string {
  let result = ''
  for (const char of text.normalize('NFC')) {
    const code = char.codePointAt(0)!
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) result += char
    else if (WIN_ANSI_EXTRA[code] !== undefined) result += String.fromCharCode(WIN_ANSI_EXTRA[code])
    else if (code === 0x09 || code === 0x0a || code === 0x0d) result += ' '
    else result += '?'
  }
  return result
}

function escapePdfText(text: string): string {
  return text.replace(/[\\()]/g, (char) => `\\${char}`)
}

function assemble(pages: PageStream[], width: number, height: number, title: string, now: Date): string {
  // 1 catalog, 2 page tree, 3 and 4 fonts, 5 document info, then a page and its content per page
  const objects: string[] = []
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  objects[5] = `<< /Title (${escapePdfText(title)}) /Producer (gridvuejs) /CreationDate (D:${pdfDate(now)}) >>`
  pages.forEach((stream, i) => {
    const pageId = 6 + i * 2
    const contentId = pageId + 1
    const filter = stream.deflated ? ' /Filter /FlateDecode' : ''
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(width)} ${n(height)}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    objects[contentId] = `<< /Length ${stream.data.length}${filter} >>\nstream\n${stream.data}\nendstream`
  })

  // Every character is one byte, so string lengths are byte offsets
  let pdf = '%PDF-1.4\n%âãÏÓ\n'
  const offsets: number[] = []
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return pdf
}

function pdfDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  )
}

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff
  return bytes
}

/** Numbers in content streams: at most 2 decimals */
function n(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}
