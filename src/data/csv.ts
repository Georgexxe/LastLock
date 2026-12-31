export interface CsvRow {
  /** Line in the file where the row starts, counting from 1. */
  line: number
  cells: string[]
}

export class CsvError extends Error {
  constructor(message: string, readonly line: number) {
    super(message)
  }
}

/** Reads comma or semicolon separated text: byte-order mark, quoted cells, doubled quotes and any line ending. */
export function parseCsv(text: string): CsvRow[] {
  const source = text.replace(/^\uFEFF/, '')
  const header = source.slice(0, source.search(/\r|\n|$/))
  const separator = !header.includes(',') && header.includes(';') ? ';' : ','
  const rows: CsvRow[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let wasQuoted = false
  let line = 1
  let start = 1
  const endCell = () => {
    cells.push(wasQuoted ? cell : cell.trim())
    cell = ''
    wasQuoted = false
  }
  const endRow = () => {
    endCell()
    if (cells.some((value) => value !== '')) rows.push({ line: start, cells })
    cells = []
  }
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else {
        if (char === '\n') line++
        cell += char
      }
    } else if (char === '"' && cell.trim() === '') {
      quoted = true
      wasQuoted = true
      cell = ''
    } else if (char === separator) endCell()
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++
      endRow()
      line++
      start = line
    } else if (!wasQuoted || char.trim() !== '') cell += char
  }
  if (quoted) throw new CsvError(`Line ${start} opens a quote and never closes it.`, start)
  endRow()
  return rows
}

const FORMULA = /^[=+\-@\t\r]/

/** Writes one cell. A leading apostrophe stops spreadsheet programs from running text as a formula. */
function writeCell(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value
  return /[",;\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function writeCsv(rows: readonly (readonly string[])[]): string {
  return `${rows.map((row) => row.map(writeCell).join(',')).join('\r\n')}\r\n`
}

/** Undoes the protective apostrophe added by `writeCsv`. */
export const readCell = (value: string): string => (/^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value)
