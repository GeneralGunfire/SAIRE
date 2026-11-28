import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'

import { finalize, ImportError, prepare, readDataFile, readJson } from './import'
import { colIndex, readXlsx, serialToIso, XlsxError } from './xlsx'

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

function workbook(sheets: { name: string; xml: string }[], opts: { date1904?: boolean } = {}) {
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(`<workbook ${NS}>${opts.date1904 ? '<workbookPr date1904="1"/>' : ''}<sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
    'xl/sharedStrings.xml': strToU8(`<sst ${NS}><si><t>Region</t></si><si><t>Amount</t></si><si><t>Paid on</t></si><si><t>Tom &amp; Jerry</t></si><si><r><t>Rich </t></r><r><t>text</t></r></si></sst>`),
    'xl/styles.xml': strToU8(`<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>`),
  }
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`<worksheet ${NS}><sheetData>${s.xml}</sheetData></worksheet>`)))
  return zipSync(files)
}

describe('readXlsx', () => {
  const sheet1 = `
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
    <row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>1234.5</v></c><c r="C2" s="1"><v>45000</v></c></row>
    <row r="3"><c r="A3" t="inlineStr"><is><t>Inline</t></is></c><c r="B3"><v>7</v></c><c r="C3" s="2"><v>45000.5</v></c><c r="E3" t="b"><v>1</v></c></row>
    <row r="5"><c r="A5" t="s"><v>4</v></c><c r="B5" t="e"><v>#DIV/0!</v></c></row>`

  it('reads strings, numbers, dates, booleans, inline text and keeps row and column positions', () => {
    const [s] = readXlsx(workbook([{ name: 'Payments', xml: sheet1 }]))
    expect(s.name).toBe('Payments')
    expect(s.rows[0]).toEqual(['Region', 'Amount', 'Paid on'])
    expect(s.rows[1]).toEqual(['Tom & Jerry', 1234.5, '2023-03-15'])
    expect(s.rows[2][0]).toBe('Inline')
    expect(s.rows[2][2]).toBe('2023-03-15T12:00:00') // a date with a time of day
    expect(s.rows[2][4]).toBe(true) // gap in column D is left empty
    expect(s.rows[2][3]).toBeUndefined()
    expect(s.rows[3]).toEqual([]) // the skipped row 4 is an empty row, so row numbers line up
    expect(s.rows[4][0]).toBe('Rich text')
    expect(s.rows[4][1]).toBeNull() // an Excel error is a missing value
  })
  it('lists several sheets in order', () => {
    const sheets = readXlsx(workbook([{ name: 'A', xml: '<row r="1"><c r="A1"><v>1</v></c></row>' }, { name: 'B', xml: '<row r="1"><c r="A1"><v>2</v></c></row>' }]))
    expect(sheets.map(s => s.name)).toEqual(['A', 'B'])
    expect(sheets[1].rows[0][0]).toBe(2)
  })
  it('understands the 1904 date system', () => {
    expect(serialToIso(0, true)).toBe('1904-01-01')
    expect(serialToIso(1, false)).toBe('1899-12-31')
    expect(serialToIso(45000)).toBe('2023-03-15')
  })
  it('turns column letters into indexes', () => {
    expect([colIndex('A1'), colIndex('Z9'), colIndex('AA1'), colIndex('AB12')]).toEqual([0, 25, 26, 27])
  })
  it('refuses a file that is not a workbook, with a plain message', () => {
    expect(() => readXlsx(new Uint8Array([1, 2, 3, 4]))).toThrow(XlsxError)
    expect(() => readXlsx(zipSync({ 'hello.txt': strToU8('hi') }))).toThrow(/does not look like an Excel workbook/)
  })
})

describe('readJson', () => {
  it('reads a list of records, using the union of keys', () => {
    const f = readJson('[{"a":1,"b":"x"},{"a":2,"c":true}]')
    expect(f.sheets[0].rows).toEqual([['a', 'b', 'c'], [1, 'x', undefined], [2, undefined, true]])
  })
  it('reads columns/rows and an object of arrays', () => {
    expect(readJson('{"columns":["a","b"],"rows":[[1,2],[3,4]]}').sheets[0].rows).toEqual([['a', 'b'], [1, 2], [3, 4]])
    expect(readJson('{"a":[1,2],"b":[3]}').sheets[0].rows).toEqual([['a', 'b'], [1, 3], [2, undefined]])
  })
  it('keeps nested values as text and says so', () => {
    const f = readJson('[{"a":{"x":1}}]')
    expect(f.sheets[0].rows[1][0]).toBe('{"x":1}')
    expect(f.notes.join(' ')).toMatch(/nested/)
  })
  it('explains what is wrong with unusable JSON', () => {
    expect(() => readJson('{oops')).toThrow(/not valid JSON/)
    expect(() => readJson('"just text"')).toThrow(/not a table/)
    expect(() => readJson('[]')).toThrow(ImportError)
  })
})

describe('prepare', () => {
  const grid = [
    ['Region', 'Region', '', 'Amount', 'Notes'],
    ['Gauteng', 'x', '1', '1 200', null],
    ['', '', '', '', ''],
    ['Limpopo', 'y', '2', 'R 300', null],
    ['Free State', 'z', '3', 'lots', null],
  ]
  const d = prepare(grid)
  it('names columns uniquely and reports it', () => {
    expect(d.columns.map(c => c.name)).toEqual(['Region', 'Region (2)', 'Column 3', 'Amount', 'Notes'])
    expect(d.issues.map(i => i.text).join('\n')).toContain('"Region (2)"')
  })
  it('counts and reports completely empty rows rather than dropping them silently', () => {
    expect(d.rowCount).toBe(3)
    expect(d.emptyRowsRemoved).toBe(1)
    expect(d.issues.some(i => /1 completely empty row was left out/.test(i.text))).toBe(true)
  })
  it('flags an empty column and a nearly-numeric one', () => {
    expect(d.columns[4].emptyColumn).toBe(true)
    expect(d.issues.some(i => i.text.includes('"Notes" is empty in every row'))).toBe(true)
    const amount = d.columns[3]
    expect(amount.type).toBe('text')
    expect(amount.inference.checks.number.failed).toBe(1)
    expect(amount.inference.checks.number.examples).toEqual(['lots'])
  })
  it('detects the types it can be sure of', () => {
    expect(d.columns[2].type).toBe('number')
  })
  it('works without a heading row', () => {
    const n = prepare([[1, 2], [3, 4]], { header: false })
    expect(n.columns.map(c => c.name)).toEqual(['Column 1', 'Column 2'])
    expect(n.rowCount).toBe(2)
  })
})

describe('finalize', () => {
  const d = prepare([['Name', 'Amount', 'When'], ['a', '10', '2023-01-05'], ['b', 'ten', '07/02/2023'], ['c', '3,5', 'someday']])
  it('converts to the chosen types and reports every value that could not convert', () => {
    const { table, conversion } = finalize(d, { 1: 'number', 2: 'date' })
    expect(table.columns.map(c => c.type)).toEqual(['text', 'number', 'date'])
    expect(table.rows[0]).toEqual({ Name: 'a', Amount: 10, When: '2023-01-05' })
    expect(table.rows[1]).toEqual({ Name: 'b', Amount: null, When: '2023-02-07' })
    expect(table.rows[2].Amount).toBe(3.5)
    expect(conversion).toEqual([
      { column: 'Amount', type: 'number', failed: 1, examples: ['ten'] },
      { column: 'When', type: 'date', failed: 1, examples: ['someday'] },
    ])
  })
  it('keeps text exactly as written', () => {
    const { table, conversion } = finalize(d, { 1: 'text', 2: 'text' })
    expect(conversion).toEqual([])
    expect(table.rows[1].Amount).toBe('ten')
  })
  it('allows renaming and leaving a column out', () => {
    const { table } = finalize(d, {}, { 0: 'Who', 2: '' })
    expect(table.columns.map(c => c.name)).toEqual(['Who', 'Amount'])
  })
  it('refuses duplicate names', () => {
    expect(() => finalize(d, {}, { 0: 'Amount' })).toThrow(/both named "Amount"/)
  })
})

describe('readDataFile', () => {
  it('reads CSV text and reports what it assumed', async () => {
    const f = await readDataFile(new File(['a;b\n1;2\n3;4\n'], 'x.csv', { type: 'text/csv' }))
    expect(f.format).toBe('csv')
    expect(f.sheets[0].rows).toEqual([['a', 'b'], ['1', '2'], ['3', '4']])
    expect(f.notes.join(' ')).toContain(';')
  })
  it('rejects empty, unsupported and old Excel files with a reason', async () => {
    await expect(readDataFile(new File([], 'x.csv'))).rejects.toThrow(/empty/)
    await expect(readDataFile(new File(['x'], 'x.xls'))).rejects.toThrow(/\.xls/)
    await expect(readDataFile(new File(['x'], 'x.pdf', { type: 'application/pdf' }))).rejects.toThrow(/cannot be imported/)
    await expect(readDataFile(new File(['not a zip'], 'x.xlsx'))).rejects.toThrow(ImportError)
  })
})
