import { addDays, addMonths, daysBetween } from './dates'
import type { Transaction } from './types'

export interface Cadence {
  label: string
  /** Typical length in days, and how many days a charge may drift */
  days: number
  slack: number
  perYear: number
  minCharges: number
  step: { days: number } | { months: number }
}

const CADENCES: Cadence[] = [
  { label: 'Weekly', days: 7, slack: 1, perYear: 52, minCharges: 4, step: { days: 7 } },
  { label: 'Every 2 weeks', days: 14, slack: 2, perYear: 26, minCharges: 4, step: { days: 14 } },
  { label: 'Monthly', days: 30.4, slack: 5, perYear: 12, minCharges: 3, step: { months: 1 } },
  { label: 'Quarterly', days: 91, slack: 9, perYear: 4, minCharges: 3, step: { months: 3 } },
  { label: 'Every 6 months', days: 182, slack: 12, perYear: 2, minCharges: 3, step: { months: 6 } },
  { label: 'Yearly', days: 365, slack: 15, perYear: 1, minCharges: 2, step: { months: 12 } },
]

export interface Charge {
  date: string
  /** Positive cost in hundredths */
  amount: number
}

export interface RecurringCost {
  key: string
  payee: string
  category: string
  account: string
  cadence: Cadence
  /** Oldest first */
  charges: Charge[]
  /** Latest price for a fixed cost, average of the last few charges for a varying one */
  amount: number
  varies: boolean
  perYear: number
  nextDate: string
  active: boolean
  priceChange: { from: number; to: number; date: string } | null
}

interface Entry extends Charge {
  source: Transaction
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const isCost = (transaction: Transaction) =>
  transaction.amount < 0 &&
  transaction.payee !== '' &&
  !/^(transfer|payment)\s*:|^(starting balance|(manual|reconciliation) balance adjustment)$/i.test(
    transaction.payee
  )

/** "NETFLIX.COM 0423" and "Netflix.com" are the same payee. */
const payeeKey = (payee: string) =>
  payee
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, ' ')
    .trim() || payee.toLowerCase()

/** One entry per purchase: YNAB exports each part of a split as its own row. */
function toEntries(transactions: Transaction[]): Entry[] {
  const entries: Entry[] = []
  const splits = new Map<string, Entry>()
  for (const transaction of transactions) {
    const parts = /^Split \(\d+\/(\d+)\)/i.exec(transaction.memo)
    const splitKey = parts && `${transaction.account}|${transaction.date}|${parts[1]}`
    const existing = splitKey && splits.get(splitKey)
    if (existing) {
      existing.amount -= transaction.amount
      continue
    }
    const entry = { date: transaction.date, amount: -transaction.amount, source: transaction }
    entries.push(entry)
    if (splitKey) splits.set(splitKey, entry)
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date))
}

/** Finds the rhythm of a series, allowing the odd skipped or off-schedule charge. */
function findCadence(entries: Entry[]): Cadence | null {
  if (entries.length < 2) return null
  const gaps = entries.slice(1).map((entry, i) => daysBetween(entries[i].date, entry.date))
  const typical = median(gaps)
  const cadence = CADENCES.find(({ days, slack }) => Math.abs(typical - days) <= slack)
  if (!cadence || entries.length < cadence.minCharges) return null
  const onTime = gaps.filter((gap) => {
    const periods = Math.round(gap / cadence.days)
    return periods >= 1 && periods <= 2 && Math.abs(gap - periods * cadence.days) <= cadence.slack
  })
  return onTime.length / gaps.length >= 0.75 ? cadence : null
}

const close = (a: number, b: number, tolerance: number) =>
  Math.abs(a - b) <= Math.max(a, b) * tolerance

/** A fixed price holds steady between most charges, even if it steps up now and then. */
function isFixed(entries: Entry[]): boolean {
  const steady = entries.slice(1).filter((entry, i) => close(entry.amount, entries[i].amount, 0.02))
  const allowedSteps = Math.max(1, Math.floor(entries.length / 6))
  return entries.length - 1 - steady.length <= allowedSteps
}

/** Bills such as electricity move around, but stay in the same region. */
function isPlausibleBill(entries: Entry[], cadence: Cadence): boolean {
  if (cadence.days < 28 || entries.length < 3) return false
  const middle = median(entries.map((entry) => entry.amount))
  const near = entries.filter(({ amount }) => amount >= middle * 0.4 && amount <= middle * 2)
  return near.length / entries.length >= 0.85
}

function describe(key: string, entries: Entry[], asOf: string): RecurringCost | null {
  const cadence = findCadence(entries)
  if (!cadence) return null
  const varies = !isFixed(entries)
  if (varies && !isPlausibleBill(entries, cadence)) return null
  // Two charges a year apart prove little unless they are about the same price.
  if (entries.length === 2 && !close(entries[0].amount, entries[1].amount, 0.35)) return null

  const last = entries[entries.length - 1]
  const recent = entries.slice(-6)
  const amount = varies
    ? Math.round(recent.reduce((sum, entry) => sum + entry.amount, 0) / recent.length)
    : last.amount

  let priceChange: RecurringCost['priceChange'] = null
  if (!varies) {
    for (let i = entries.length - 1; i > 0 && !priceChange; i--) {
      if (!close(entries[i].amount, entries[i - 1].amount, 0.02)) {
        priceChange = { from: entries[i - 1].amount, to: entries[i].amount, date: entries[i].date }
      }
    }
  }

  const { step } = cadence
  const anchorDay = Math.max(...recent.map((entry) => Number(entry.date.slice(8))))
  const endsMonth = addDays(last.date, 1).endsWith('-01')
  const nextDate =
    'days' in step
      ? addDays(last.date, step.days)
      : addMonths(last.date, step.months, endsMonth ? anchorDay : undefined)

  return {
    key,
    payee: last.source.payee,
    category: last.source.category,
    account: last.source.account,
    cadence,
    charges: entries.map(({ date, amount }) => ({ date, amount })),
    amount,
    varies,
    perYear: amount * cadence.perYear,
    nextDate,
    active: daysBetween(nextDate, asOf) <= cadence.slack + cadence.days * 0.35,
    priceChange,
  }
}

/** Splits a payee's purchases into runs of near-identical prices. */
function groupByPrice(entries: Entry[]): Entry[][] {
  const groups: Entry[][] = []
  for (const entry of [...entries].sort((a, b) => a.amount - b.amount)) {
    const group = groups[groups.length - 1]
    if (group && close(group[group.length - 1].amount, entry.amount, 0.02)) group.push(entry)
    else groups.push([entry])
  }
  return groups.map((group) => group.sort((a, b) => a.date.localeCompare(b.date)))
}

/** Rejoins a subscription whose price changed: one run stops and the next picks up on schedule. */
function joinPriceChanges(groups: Entry[][]): Entry[][] {
  const runs = groups
    .filter((group) => findCadence(group))
    .sort((a, b) => a[0].date.localeCompare(b[0].date))
  const joined: Entry[][] = []
  for (const run of runs) {
    const cadence = findCadence(run)!
    const earlier = joined.find((candidate) => {
      const last = candidate[candidate.length - 1]
      return (
        findCadence(candidate) === cadence &&
        Math.abs(daysBetween(last.date, run[0].date) - cadence.days) <= cadence.slack &&
        close(last.amount, run[0].amount, 0.35)
      )
    })
    if (earlier) earlier.push(...run)
    else joined.push([...run])
  }
  return joined
}

/**
 * The date to judge "still active" against. An export can be months old, so this is the newest
 * transaction rather than today; scheduled transactions in the future don't count.
 */
export function ledgerDate(transactions: Transaction[], now: string): string {
  let latest = ''
  for (const { date } of transactions) if (date <= now && date > latest) latest = date
  return latest || now
}

export function findRecurring(transactions: Transaction[], now: string): RecurringCost[] {
  const asOf = ledgerDate(transactions, now)
  const byPayee = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    if (!isCost(transaction) || transaction.date > asOf) continue
    const key = payeeKey(transaction.payee)
    const group = byPayee.get(key)
    if (group) group.push(transaction)
    else byPayee.set(key, [transaction])
  }

  const found: RecurringCost[] = []
  for (const [key, group] of byPayee) {
    const entries = toEntries(group)
    const whole = describe(key, entries, asOf)
    if (whole) {
      found.push(whole)
      continue
    }
    // Otherwise a subscription may be hiding among other purchases, like Prime among Amazon orders.
    for (const run of joinPriceChanges(groupByPrice(entries))) {
      // Two similar prices a year apart are likely chance when there are many to pick from.
      if (run.length < 3) continue
      const cost = describe(`${key}#${run[0].date}#${run[0].amount}`, run, asOf)
      if (cost) found.push(cost)
    }
  }
  return found.sort((a, b) => b.perYear - a.perYear)
}
