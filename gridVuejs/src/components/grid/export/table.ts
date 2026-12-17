import { formatDateDynamic, ISO_DATE } from '..'

export interface ExportColumn {
  field: string
  title: string
  format?: string
}

/** What the Excel and PDF exports write: the visible columns and every row to export. */
export interface ExportTable {
  /** File name without its extension */
  fileName: string
  columns: ExportColumn[]
  rows: Record<string, any>[]
}

/** A value as text, the way a Vue template shows it */
export function toText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object' && !(value instanceof Date)) return JSON.stringify(value)
  return String(value)
}

/** The cell's date when the value is a Date, or an ISO date string in a column with a format */
export function dateOf(value: unknown, column: ExportColumn): Date | null {
  const isDate =
    value instanceof Date ||
    (!!column.format && typeof value === 'string' && ISO_DATE.test(value))
  if (!isDate) return null

  const date = new Date(value as Date | string)
  return isNaN(date.getTime()) ? null : date
}

/** The text the grid shows in a cell (custom cell slots and renderers are not used) */
export function displayText(column: ExportColumn, row: Record<string, any>): string {
  const value = row[column.field]
  if (column.format) {
    const date = dateOf(value, column)
    if (date) return formatDateDynamic(date, column.format)
  }
  return toText(value)
}
