import { useMemo } from 'react'
import { formatDate, formatShortDate, today } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { findRecurring, ledgerDate, type RecurringCost } from '../lib/recurring'
import type { Currency, Ledger } from '../lib/types'

interface Props {
  ledger: Ledger
  onChange: (ledger: Ledger) => void
}

export function RecurringPage({ ledger, onChange }: Props) {
  const { transactions, currency, dismissed } = ledger
  const { found, asOf } = useMemo(
    () => ({
      found: findRecurring(transactions, today()),
      asOf: ledgerDate(transactions, today()),
    }),
    [transactions]
  )

  if (found.length === 0) {
    return (
      <>
        <h1>Recurring</h1>
        <div className="empty">
          <h2>No recurring costs found</h2>
          <p>
            {transactions.length === 0
              ? 'Import your transactions and repeating charges will be picked out for you.'
              : 'A cost shows up here once it repeats: three times for monthly bills, twice for yearly ones.'}
          </p>
          <a className="button" href="#/import">
            Go to Import
          </a>
        </div>
      </>
    )
  }

  const kept = found.filter((cost) => !dismissed.includes(cost.key))
  const active = kept.filter((cost) => cost.active)
  const stopped = kept.filter((cost) => !cost.active)
  const hidden = found.filter((cost) => dismissed.includes(cost.key))
  const perYear = active.reduce((sum, cost) => sum + cost.perYear, 0)
  const upcoming = [...active].sort((a, b) => a.nextDate.localeCompare(b.nextDate)).slice(0, 5)

  const dismiss = (key: string) => onChange({ ...ledger, dismissed: [...dismissed, key] })
  const restore = (key: string) =>
    onChange({ ...ledger, dismissed: dismissed.filter((item) => item !== key) })

  return (
    <>
      <h1>Recurring</h1>
      <div className="summary">
        <section className="total">
          <p>You’re committed to about</p>
          <p className="figure money">
            {formatMoney(Math.round(perYear / 12), currency)}
            <span> a month</span>
          </p>
          <p>
            {formatMoney(perYear, currency)} a year across {active.length}{' '}
            {active.length === 1 ? 'cost' : 'costs'}, based on transactions up to {formatDate(asOf)}
          </p>
        </section>
        {upcoming.length > 0 && (
          <section className="upcoming">
            <h2>Next up</h2>
            <ol>
              {upcoming.map((cost) => (
                <li key={cost.key}>
                  <time dateTime={cost.nextDate}>{formatShortDate(cost.nextDate)}</time>
                  <span>{cost.payee}</span>
                  <span className="money">
                    {cost.varies && '~'}
                    {formatMoney(cost.amount, currency)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <CostList title="Active" costs={active} currency={currency} onDismiss={dismiss} />
      <CostList title="Stopped" costs={stopped} currency={currency} onDismiss={dismiss} />

      {hidden.length > 0 && (
        <details className="hidden-costs">
          <summary>Marked not recurring ({hidden.length})</summary>
          <ul>
            {hidden.map((cost) => (
              <li key={cost.key}>
                {cost.payee}
                <button onClick={() => restore(cost.key)} aria-label={`Restore ${cost.payee}`}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

interface ListProps {
  title: string
  costs: RecurringCost[]
  currency: Currency
  onDismiss: (key: string) => void
}

function CostList({ title, costs, currency, onDismiss }: ListProps) {
  if (costs.length === 0) return null
  const money = (cents: number) => formatMoney(cents, currency)

  return (
    <section className="costs" aria-label={title}>
      <h2>{title}</h2>
      {costs.map((cost) => {
        const last = cost.charges[cost.charges.length - 1]
        const paid = cost.charges.reduce((sum, charge) => sum + charge.amount, 0)
        const change = cost.priceChange
        return (
          <details key={cost.key} className="cost">
            <summary>
              <span className="who">
                <strong>{cost.payee}</strong>
                <small>{[cost.cadence.label, cost.category].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="when">
                {cost.active
                  ? `Next ${formatShortDate(cost.nextDate)}`
                  : `Last charged ${formatDate(last.date)}`}
                {change && cost.active && (
                  <small className={change.to > change.from ? 'price-up' : ''}>
                    {change.to > change.from ? 'Up' : 'Down'} from {money(change.from)} on{' '}
                    {formatDate(change.date)}
                  </small>
                )}
              </span>
              <span className="price">
                <strong className="money">{money(cost.amount)}</strong>
                <small>
                  {cost.varies
                    ? 'average, varies'
                    : cost.cadence.perYear === 12
                      ? `${money(cost.perYear)} a year`
                      : `${money(Math.round(cost.perYear / 12))} a month`}
                </small>
              </span>
            </summary>
            <div className="history">
              <p>
                {cost.charges.length} charges from {cost.account}, {money(paid)} in total
              </p>
              <ul>
                {[...cost.charges]
                  .reverse()
                  .slice(0, 12)
                  .map((charge, index) => (
                    <li key={index}>
                      <time dateTime={charge.date}>{formatDate(charge.date)}</time>
                      <span className="money">{money(charge.amount)}</span>
                    </li>
                  ))}
              </ul>
              {cost.charges.length > 12 && <p>Showing the latest 12.</p>}
              <button onClick={() => onDismiss(cost.key)}>Not recurring</button>
            </div>
          </details>
        )
      })}
    </section>
  )
}
