import { strToU8, zipSync } from 'fflate'
import { formatMoney, parseAmount } from '../../src/lib/money'
import { EMPTY_LEDGER } from '../../src/lib/types'
import { newTransactions, parseRegister, readExportFile } from '../../src/lib/ynabImport'

const HEADER =
  '"Account","Flag","Date","Payee","Category Group/Category","Category Group","Category","Memo","Outflow","Inflow","Cleared"'
const row = (date: string, payee: string, out: string, into = '$0.00', memo = '') =>
  `"Visa","","${date}","${payee}","Bills: TV","Bills","TV","${memo}","${out}","${into}","Cleared"`
const file = (...rows: string[]) => [HEADER, ...rows].join('\n')

describe('parseAmount', () => {
  it.each([
    ['$1,234.50', 123450],
    ['1.234,50 €', 123450],
    ['1 234,50 kr', 123450],
    ['RM378.00', 37800],
    ['Rs.500', 50000],
    ['8.76', 876],
    ['¥1,500', 150000],
    ['-$5.00', -500],
    ['', null],
  ])('reads %s', (text, cents) => expect(parseAmount(text)).toBe(cents))
})

describe('parseRegister', () => {
  it('reads rows with a BOM, escaped quotes, commas and newlines', () => {
    const { transactions } = parseRegister(
      '\uFEFF' + file(row('12/31/2025', 'Bob ""B"" Smith, Inc', '$1,015.49', '$0.00', 'a\nb'))
    )
    expect(transactions).toHaveLength(1)
    expect(transactions[0]).toMatchObject({
      date: '2025-12-31',
      payee: 'Bob "B" Smith, Inc',
      amount: -101549,
      category: 'TV',
      memo: 'a\nb',
      cleared: 'Cleared',
    })
  })

  it('works out the date order, and flags dates that fit both', () => {
    expect(parseRegister(file(row('31/05/2023', 'A', '$1.00')))).toMatchObject({
      dateOrder: 'dmy',
      ambiguousDates: false,
    })
    const text = file(row('04/05/2023', 'A', '$1.00'))
    expect(parseRegister(text).ambiguousDates).toBe(true)
    expect(parseRegister(text).transactions[0].date).toBe('2023-04-05')
    expect(parseRegister(text, 'dmy').transactions[0].date).toBe('2023-05-04')
  })

  it('reads tab-separated European exports', () => {
    const { transactions, currency } = parseRegister(
      HEADER.replaceAll('"', '').replaceAll(',', '\t') +
        '\nGiro\t\t22.06.2026\tBäcker\tEssen: Brot\tEssen\tBrot\t\t1.234,50 €\t0,00 €\tCleared'
    )
    expect(transactions[0]).toMatchObject({ date: '2026-06-22', amount: -123450 })
    expect(formatMoney(-123450, currency)).toBe('−1.234,50 €')
  })

  it('reports unreadable rows and rejects other files', () => {
    const parsed = parseRegister(
      file(row('02/30/2025', 'A', '$1.00'), row('02/20/2025', 'B', '$1.00'))
    )
    expect(parsed.transactions).toHaveLength(1)
    expect(parsed.skipped[0].row).toBe(2)
    expect(() => parseRegister('a,b\n1,2')).toThrow(/Missing columns/)
    expect(() => parseRegister('"Month","Category","Assigned"\n')).toThrow(/plan file/)
  })

  it('finds the register inside the exported zip', () => {
    const zip = zipSync({
      'My Plan - Plan.csv': strToU8('"Month"'),
      'My Plan - Register.csv': strToU8(HEADER),
    })
    expect(readExportFile(zip)).toBe(HEADER)
    expect(() => readExportFile(zipSync({ 'x.txt': strToU8('x') }))).toThrow(/no register/)
  })

  it('skips rows already imported but keeps genuine repeats', () => {
    const coffee = row('01/13/2025', 'Cafe', '$4.00')
    const first = parseRegister(file(coffee, coffee))
    expect(first.transactions).toHaveLength(2)
    const ledger = { ...EMPTY_LEDGER, transactions: first.transactions }
    const again = parseRegister(file(coffee, coffee, row('01/14/2025', 'Cafe', '$4.00')))
    expect(newTransactions(ledger, again).map((item) => item.date)).toEqual(['2025-01-14'])
  })
})
