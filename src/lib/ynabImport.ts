import { strFromU8, unzipSync } from 'fflate'
import { parseDelimited } from './csv'
import { isoDate } from './dates'
import { detectCurrency, parseAmount } from './money'
import type { Cleared, Currency, Ledger, Transaction } from './types'

export type DateOrder = 'mdy' | 'dmy' | 'ymd'

export interface ParsedRegister {
  transactions: Transaction[]
  currency: Currency
  dateOrder: DateOrder
  /** True when the dates fit both month-first and day-first, so the user should confirm */
  ambiguousDates: boolean
  /** Rows that could not be read, with their row number (the header is row 1) */
  skipped: { row: number; reason: string }[]
}

export class ImportError extends Error {}

const REQUIRED = ['account', 'date', 'payee', 'outflow', 'inflow']

/** Pulls the register text out of an export: YNAB's zip, or the CSV/TSV inside it. */
export function readExportFile(bytes: Uint8Array): string {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (!isZip) return new TextDecoder().decode(bytes)

  const isRegister = (name: string) =>
    /register\.(csv|tsv)$/i.test(name) && !name.startsWith('__MACOSX')
  let files
  try {
    files = unzipSync(bytes, { filter: (file) => isRegister(file.name) })
  } catch {
    throw new ImportError('That zip file could not be opened. Try exporting from YNAB again.')
  }
  const register = Object.values(files)[0]
  if (!register) {
    throw new ImportError(
      'That zip has no register file in it. YNAB’s export contains one ending in “Register.csv”.'
    )
  }
  return strFromU8(register)
}

const dateParts = (text: string) => text.trim().split(/[/.\-\s]+/)

function toIso(text: string, order: DateOrder): string | null {
  const parts = dateParts(text)
  if (parts.length !== 3 || parts.some((part) => !/^\d+$/.test(part))) return null
  const [a, b, c] = parts.map(Number)
  if (order === 'ymd') return isoDate(a, b, c)
  const year = c < 100 ? 2000 + c : c
  return order === 'mdy' ? isoDate(year, a, b) : isoDate(year, b, a)
}

function detectDateOrder(dates: string[]): { order: DateOrder; ambiguous: boolean } {
  if (dates.some((date) => /^\s*\d{4}\D/.test(date))) return { order: 'ymd', ambiguous: false }
  const fits = (order: DateOrder) => dates.filter((date) => toIso(date, order)).length
  const mdy = fits('mdy')
  const dmy = fits('dmy')
  return { order: dmy > mdy ? 'dmy' : 'mdy', ambiguous: mdy === dmy && mdy > 0 }
}

function parseCleared(text: string): Cleared {
  const value = text.trim().toLowerCase()
  if (value === 'reconciled' || value === 'r') return 'Reconciled'
  if (value === 'cleared' || value === 'c') return 'Cleared'
  return 'Uncleared'
}

export function parseRegister(input: string, forcedOrder?: DateOrder): ParsedRegister {
  const text = input.replace(/^\uFEFF/, '')
  const header = text.slice(0, text.search(/\r?\n|$/))
  const rows = parseDelimited(text, header.includes('\t') ? '\t' : ',')
  const columns = (rows.shift() ?? []).map((name) => name.trim().toLowerCase())

  if (columns.includes('assigned') || columns.includes('budgeted')) {
    throw new ImportError(
      'That is YNAB’s plan file. Choose the one ending in “Register.csv”, or the whole zip.'
    )
  }
  const missing = REQUIRED.filter((name) => !columns.includes(name))
  if (missing.length > 0) {
    throw new ImportError(
      `This doesn’t look like a YNAB register. Missing columns: ${missing.join(', ')}.`
    )
  }

  const at = (row: string[], name: string) => row[columns.indexOf(name)]?.trim() ?? ''
  const detected = detectDateOrder(rows.map((row) => at(row, 'date')))
  const dateOrder = forcedOrder ?? detected.order
  const skipped: ParsedRegister['skipped'] = []
  const transactions: Transaction[] = []
  const seen = new Map<string, number>()

  rows.forEach((row, index) => {
    const date = toIso(at(row, 'date'), dateOrder)
    const outflow = at(row, 'outflow')
    const inflow = at(row, 'inflow')
    const out = parseAmount(outflow)
    const into = parseAmount(inflow)
    if (!date) {
      skipped.push({ row: index + 2, reason: `unreadable date “${at(row, 'date')}”` })
      return
    }
    if (out === null && into === null) {
      skipped.push({ row: index + 2, reason: 'no amount' })
      return
    }
    const account = at(row, 'account')
    const payee = at(row, 'payee')
    const amount = (into ?? 0) - (out ?? 0)
    // Identical rows are legitimate (two coffees in a day), so number the repeats.
    const identity = [account, date, payee, amount].join('|')
    const repeat = seen.get(identity) ?? 0
    seen.set(identity, repeat + 1)
    transactions.push({
      id: crypto.randomUUID(),
      account,
      date,
      payee,
      categoryGroup: at(row, 'category group'),
      category: at(row, 'category'),
      memo: at(row, 'memo'),
      flag: at(row, 'flag'),
      amount,
      cleared: parseCleared(at(row, 'cleared')),
      importKey: `${identity}|${repeat}`,
    })
  })

  const sample = rows.map((row) => at(row, 'outflow') || at(row, 'inflow')).find(Boolean) ?? ''
  return {
    transactions,
    currency: detectCurrency(sample),
    dateOrder,
    ambiguousDates: detected.ambiguous,
    skipped,
  }
}

/** The imported rows that are not in the ledger already. */
export function newTransactions(ledger: Ledger, parsed: ParsedRegister): Transaction[] {
  const known = new Set(ledger.transactions.map((transaction) => transaction.importKey))
  return parsed.transactions.filter((transaction) => !known.has(transaction.importKey))
}
