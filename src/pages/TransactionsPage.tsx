import { useMemo, useState } from 'react'
import { formatDate, today } from '../lib/dates'
import { formatMoney } from '../lib/money'
import type { Ledger, Transaction } from '../lib/types'
import { TransactionForm } from './TransactionForm'

const PAGE_SIZE = 100

interface Props {
  ledger: Ledger
  onChange: (ledger: Ledger) => void
}

export function TransactionsPage({ ledger, onChange }: Props) {
  const { transactions, currency } = ledger
  const [account, setAccount] = useState('')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null)

  const balances = useMemo(() => {
    const totals = new Map<string, number>()
    for (const { account, amount } of transactions) {
      totals.set(account, (totals.get(account) ?? 0) + amount)
    }
    return [...totals].sort(([a], [b]) => a.localeCompare(b))
  }, [transactions])

  // The chosen account disappears when its last transaction is deleted or moved.
  const selected = balances.some(([name]) => name === account) ? account : ''

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    return transactions
      .filter(
        (transaction) =>
          (!selected || transaction.account === selected) &&
          (!query ||
            [transaction.payee, transaction.category, transaction.memo].some((text) =>
              text.toLowerCase().includes(query)
            ))
      )
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [transactions, selected, search])

  const save = (transaction: Transaction) => {
    const exists = transactions.some(({ id }) => id === transaction.id)
    onChange({
      ...ledger,
      transactions: exists
        ? transactions.map((item) => (item.id === transaction.id ? transaction : item))
        : [...transactions, transaction],
    })
    setEditing(null)
  }

  const remove = (id: string) => {
    onChange({ ...ledger, transactions: transactions.filter((item) => item.id !== id) })
    setEditing(null)
  }

  const total = balances.reduce((sum, [, balance]) => sum + balance, 0)

  return (
    <>
      <div className="page-head">
        <h1>Transactions</h1>
        <button className="primary" onClick={() => setEditing('new')}>
          Add transaction
        </button>
      </div>

      {editing && (
        <TransactionForm
          key={editing === 'new' ? 'new' : editing.id}
          transaction={editing === 'new' ? null : editing}
          defaults={{ account: selected || balances[0]?.[0] || '', date: today() }}
          transactions={transactions}
          onSave={save}
          onDelete={remove}
          onCancel={() => setEditing(null)}
        />
      )}

      {transactions.length === 0 ? (
        <div className="empty">
          <h2>No transactions yet</h2>
          <p>Bring in your YNAB export, or try the app with sample data.</p>
          <a className="button" href="#/import">
            Go to Import
          </a>
        </div>
      ) : (
        <>
          <div className="accounts" role="group" aria-label="Accounts">
            {[['', total] as const, ...balances].map(([name, balance]) => (
              <button
                key={name}
                aria-pressed={selected === name}
                onClick={() => {
                  setAccount(name)
                  setLimit(PAGE_SIZE)
                }}
              >
                <span>{name || 'All accounts'}</span>
                <strong className="money">{formatMoney(balance, currency)}</strong>
              </button>
            ))}
          </div>

          <input
            className="search"
            type="search"
            aria-label="Search transactions"
            placeholder="Search payee, category or memo"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setLimit(PAGE_SIZE)
            }}
          />

          {visible.length === 0 ? (
            <p className="muted">Nothing matches “{search}”.</p>
          ) : (
            <table className="register">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Payee</th>
                  <th>Category</th>
                  <th>Account</th>
                  <th className="number">Amount</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, limit).map((transaction) => (
                  <tr key={transaction.id}>
                    <td className="date">{formatDate(transaction.date)}</td>
                    <td className="payee">
                      <button
                        className="link"
                        onClick={() => {
                          setEditing(transaction)
                          window.scrollTo?.({ top: 0 })
                        }}
                      >
                        {transaction.payee || 'No payee'}
                      </button>
                      {transaction.memo && <small>{transaction.memo}</small>}
                    </td>
                    <td className="category">{transaction.category}</td>
                    <td className="account">{transaction.account}</td>
                    <td className={`number money ${transaction.amount > 0 ? 'inflow' : ''}`}>
                      {transaction.amount > 0 && '+'}
                      {formatMoney(transaction.amount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {visible.length > limit && (
            <button className="more" onClick={() => setLimit(limit + PAGE_SIZE)}>
              Show more ({(visible.length - limit).toLocaleString()} left)
            </button>
          )}
        </>
      )}
    </>
  )
}
