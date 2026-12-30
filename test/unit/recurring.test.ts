import sample from '../../src/assets/sample-ynab-register.csv?raw'
import { addMonths } from '../../src/lib/dates'
import { findRecurring } from '../../src/lib/recurring'
import type { Transaction } from '../../src/lib/types'
import { parseRegister } from '../../src/lib/ynabImport'

let id = 0
const charge = (payee: string, date: string, cost: number, memo = ''): Transaction => ({
  id: String(id++),
  account: 'Visa',
  date,
  payee,
  categoryGroup: '',
  category: '',
  memo,
  flag: '',
  amount: -Math.round(cost * 100),
  cleared: 'Cleared',
})
const monthly = (payee: string, start: string, costs: number[]) =>
  costs.map((cost, i) => charge(payee, addMonths(start, i), cost))
const NOW = '2026-12-30'

describe('findRecurring', () => {
  it('finds a monthly subscription, its price rise and next date', () => {
    const [cost] = findRecurring(monthly('Netflix', '2026-01-31', [15, 15, 15, 18, 18]), NOW)
    expect(cost).toMatchObject({
      amount: 1800,
      perYear: 21600,
      varies: false,
      active: true,
      nextDate: '2026-06-30',
      priceChange: { from: 1500, to: 1800, date: '2026-04-30' },
    })
    expect(cost.cadence.label).toBe('Monthly')
  })

  it('tolerates a missed month', () => {
    const charges = monthly('Spotify', '2026-01-10', [12, 12, 12, 12, 12, 12, 12])
    charges.splice(3, 1)
    expect(findRecurring(charges, NOW)).toHaveLength(1)
  })

  it('marks a cost as stopped once other transactions carry on without it', () => {
    const charges = monthly('Gym', '2026-01-05', [39, 39, 39, 39])
    expect(findRecurring(charges, NOW)[0].active).toBe(true)
    expect(findRecurring([...charges, charge('Shop', '2026-08-01', 5)], NOW)[0].active).toBe(false)
  })

  it('ignores transfers, income, irregular shopping and weekly groceries', () => {
    const groceries = [81, 34, 120, 56, 77, 43].map((cost, i) =>
      charge('Market', `2026-03-${String(1 + i * 5).padStart(2, '0')}`, cost)
    )
    const weekly = [81, 34, 120, 56].map((cost, i) =>
      charge('Grocer', `2026-03-${String(1 + i * 7).padStart(2, '0')}`, cost)
    )
    const pay = monthly('Employer', '2026-01-01', [-10, -10, -10, -10])
    const transfers = monthly('Transfer : Savings', '2026-01-01', [10, 10, 10, 10])
    expect(findRecurring([...groceries, ...weekly, ...pay, ...transfers], NOW)).toEqual([])
  })

  it('adds the parts of a split together', () => {
    const parts = ['2026-01-01', '2026-02-01', '2026-03-01'].flatMap((date) => [
      charge('Phone Co', date, 40, 'Split (1/2) me'),
      charge('Phone Co', date, 25, 'Split (2/2) them'),
    ])
    expect(findRecurring(parts, NOW)).toMatchObject([{ amount: 6500 }])
  })

  it('finds exactly the recurring costs planted in the sample data', () => {
    const costs = findRecurring(parseRegister(sample).transactions, NOW)
    const list = (active: boolean) =>
      costs
        .filter((cost) => cost.active === active)
        .map((cost) => `${cost.payee} ${cost.cadence.label}`)
        .sort()
    expect(list(true)).toEqual([
      'Amazon Monthly',
      'Beacon Renters Insurance Quarterly',
      'City Power & Light Monthly',
      'Daily Crossword Club Monthly',
      'Harbor Fiber Internet Monthly',
      'Hover Domains Yearly',
      'Maple Court Apartments Monthly',
      'Netflix Monthly',
      'Spotify Monthly',
      'iCloud+ Monthly',
    ])
    expect(list(false)).toEqual(['Ironworks Gym Monthly'])
    expect(costs.find((cost) => cost.payee === 'Amazon')?.amount).toBe(1499)
  })
})
