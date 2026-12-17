// Writes the grid's rows as an Excel workbook (.xlsx, Office Open XML) with no external library.
import { createZip } from './zip'
import { downloadFile } from './download'
import { dateOf, displayText, toText, type ExportColumn, type ExportTable } from './table'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const DOC_RELS_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG_RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const MAX_CELL_TEXT = 32767 // Excel's limit for one cell
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)
const HEADER_STYLE = 1
const FIRST_DATE_STYLE = 2

export async function exportToExcel(table: ExportTable): Promise<void> {
  downloadFile(await createWorkbook(table), `${table.fileName}.xlsx`, XLSX_TYPE)
}

export async function createWorkbook(table: ExportTable): Promise<Uint8Array<ArrayBuffer>> {
  const { columns, rows } = table
  const sheetName = toSheetName(table.fileName)

  // One cell style per distinct date format
  const dateFormats: string[] = []
  const dateStyles = columns.map((column) => {
    const code = toExcelDateFormat(column.format)
    const index = dateFormats.indexOf(code)
    return FIRST_DATE_STYLE + (index === -1 ? dateFormats.push(code) - 1 : index)
  })

  const names = columns.map((_, i) => columnName(i))
  const widths = columns.map((column) => column.title.length)
  const sheetRows: string[] = []

  sheetRows.push(
    `<row r="1">${columns.map((column, i) => textCell(`${names[i]}1`, column.title, HEADER_STYLE)).join('')}</row>`,
  )
  rows.forEach((row, r) => {
    const rowNumber = r + 2
    let cells = ''
    columns.forEach((column, i) => {
      cells += valueCell(`${names[i]}${rowNumber}`, row[column.field], column, dateStyles[i]!)
      widths[i] = Math.max(widths[i]!, displayText(column, row).length)
    })
    sheetRows.push(`<row r="${rowNumber}">${cells}</row>`)
  })

  const lastCell = `${names[names.length - 1] ?? 'A'}${rows.length + 1}`
  const hasColumns = columns.length > 0

  const sheet =
    XML_DECLARATION +
    `<worksheet xmlns="${MAIN_NS}" xmlns:r="${DOC_RELS_NS}">` +
    // Keep the header row visible while scrolling
    '<sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' +
    '</sheetView></sheetViews>' +
    (hasColumns
      ? '<cols>' +
        widths
          .map((width, i) => {
            const size = Math.min(60, Math.max(8, width + 2))
            return `<col min="${i + 1}" max="${i + 1}" width="${size}" customWidth="1"/>`
          })
          .join('') +
        '</cols>'
      : '') +
    `<sheetData>${sheetRows.join('')}</sheetData>` +
    (hasColumns ? `<autoFilter ref="A1:${lastCell}"/>` : '') +
    '</worksheet>'

  const workbook =
    XML_DECLARATION +
    `<workbook xmlns="${MAIN_NS}" xmlns:r="${DOC_RELS_NS}">` +
    `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
    (hasColumns
      ? '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">' +
        `${escapeXml(quoteSheetName(sheetName))}!$A$1:${absolute(lastCell)}` +
        '</definedName></definedNames>'
      : '') +
    '</workbook>'

  const encoder = new TextEncoder()
  return createZip([
    { name: '[Content_Types].xml', data: encoder.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: encoder.encode(ROOT_RELS) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(WORKBOOK_RELS) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml(dateFormats)) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheet) },
  ])
}

function valueCell(ref: string, value: unknown, column: ExportColumn, dateStyle: number): string {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'number') {
    return Number.isFinite(value) ? `<c r="${ref}"><v>${value}</v></c>` : textCell(ref, String(value))
  }
  if (typeof value === 'boolean') return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`

  const date = dateOf(value, column)
  if (date) return `<c r="${ref}" s="${dateStyle}"><v>${toExcelSerial(date)}</v></c>`

  return textCell(ref, toText(value))
}

function textCell(ref: string, text: string, style?: number): string {
  const styleAttribute = style ? ` s="${style}"` : ''
  const value = escapeXml(text.slice(0, MAX_CELL_TEXT))
  return `<c r="${ref}" t="inlineStr"${styleAttribute}><is><t xml:space="preserve">${value}</t></is></c>`
}

/** Days since 1899-12-30, the way Excel stores dates. Uses the local date the grid shows. */
function toExcelSerial(date: Date): number {
  const local = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  )
  return (local - EXCEL_EPOCH) / 86400000
}

/** The grid's date tokens (dd, mm, yyyy, yy) are Excel's too; anything else is shown as literal text. */
function toExcelDateFormat(format: string | undefined): string {
  if (!format) return 'yyyy-mm-dd'
  let code = ''
  for (const char of format) {
    if (/[dmy]/i.test(char)) code += char.toLowerCase()
    else if (/[\s/.,:-]/.test(char)) code += char
    else code += `\\${char}`
  }
  return code
}

/** A, B, …, Z, AA, AB, … */
function columnName(index: number): string {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  }
  return name
}

function absolute(ref: string): string {
  return ref.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2')
}

/** Sheet names: at most 31 characters, none of []:*?/\ and no leading or trailing apostrophe */
function toSheetName(fileName: string): string {
  const name = fileName
    .replace(/[[\]:*?/\\]/g, ' ')
    .replace(/^'+|'+$/g, '')
    .trim()
    .slice(0, 31)
  return name || 'Sheet1'
}

function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`
}

function escapeXml(text: string): string {
  return (
    text
      // Characters XML 1.0 does not allow
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  )
}

function stylesXml(dateFormats: string[]): string {
  const numFmts = dateFormats
    .map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escapeXml(code)}"/>`)
    .join('')
  const dateXfs = dateFormats
    .map(
      (_, i) =>
        `<xf numFmtId="${164 + i}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`,
    )
    .join('')

  return (
    XML_DECLARATION +
    `<styleSheet xmlns="${MAIN_NS}">` +
    (dateFormats.length ? `<numFmts count="${dateFormats.length}">${numFmts}</numFmts>` : '') +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
    // Header: bold, in the grid's header blue
    '<font><b/><sz val="11"/><color rgb="FF1479C9"/><name val="Calibri"/><family val="2"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE3E5F1"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${FIRST_DATE_STYLE + dateFormats.length}">` +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    dateXfs +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  )
}

const CONTENT_TYPES =
  XML_DECLARATION +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
  '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
  '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
  '</Types>'

const ROOT_RELS =
  XML_DECLARATION +
  `<Relationships xmlns="${PKG_RELS_NS}">` +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  '</Relationships>'

const WORKBOOK_RELS =
  XML_DECLARATION +
  `<Relationships xmlns="${PKG_RELS_NS}">` +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>'
