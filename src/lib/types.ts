export type Cleared = 'Uncleared' | 'Cleared' | 'Reconciled'

export interface Transaction {
  id: string
  account: string
  /** ISO calendar date, YYYY-MM-DD */
  date: string
  payee: string
  categoryGroup: string
  category: string
  memo: string
  flag: string
  /** Signed amount in hundredths of the currency unit; negative is money out */
  amount: number
  cleared: Cleared
  /** Identity of the imported row, kept through edits so re-imports can skip it */
  importKey?: string
}

export interface Currency {
  prefix: string
  suffix: string
  decimalComma: boolean
}

export interface Ledger {
  transactions: Transaction[]
  currency: Currency
  /** Keys of detected recurring costs the user said are not recurring */
  dismissed: string[]
}

export const EMPTY_LEDGER: Ledger = {
  transactions: [],
  currency: { prefix: '$', suffix: '', decimalComma: false },
  dismissed: [],
}
