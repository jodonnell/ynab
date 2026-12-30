import { useMemo, useState, type FormEvent } from 'react'
import { parseAmount } from '../lib/money'
import type { Cleared, Transaction } from '../lib/types'

interface Props {
  /** Null when adding */
  transaction: Transaction | null
  defaults: { account: string; date: string }
  transactions: Transaction[]
  onSave: (transaction: Transaction) => void
  onDelete: (id: string) => void
  onCancel: () => void
}

const unique = (values: string[]) => [...new Set(values)].filter(Boolean).sort()

export function TransactionForm({
  transaction,
  defaults,
  transactions,
  onSave,
  onDelete,
  onCancel,
}: Props) {
  const [error, setError] = useState('')
  const suggestions = useMemo(
    () => ({
      accounts: unique(transactions.map((item) => item.account)),
      payees: unique(transactions.map((item) => item.payee)),
      categories: unique(transactions.map((item) => item.category)),
    }),
    [transactions]
  )

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    const amount = parseAmount(text('amount'))
    if (!amount) {
      setError('Enter an amount, such as 12.50.')
      return
    }
    const category = text('category')
    const group = transactions.find((item) => item.category === category)?.categoryGroup ?? ''
    onSave({
      ...(transaction ?? { id: crypto.randomUUID(), flag: '' }),
      date: text('date'),
      account: text('account'),
      payee: text('payee'),
      category,
      categoryGroup: transaction?.category === category ? transaction.categoryGroup : group,
      memo: text('memo'),
      amount: text('direction') === 'in' ? Math.abs(amount) : -Math.abs(amount),
      cleared: text('cleared') as Cleared,
    })
  }

  return (
    <form
      className="panel entry"
      onSubmit={submit}
      aria-label={transaction ? 'Edit transaction' : 'Add transaction'}
    >
      <label>
        Date
        <input
          type="date"
          name="date"
          required
          defaultValue={transaction?.date ?? defaults.date}
          autoFocus
        />
      </label>
      <label>
        Payee
        <input name="payee" required list="payees" defaultValue={transaction?.payee} />
      </label>
      <label>
        Amount
        <input
          name="amount"
          required
          inputMode="decimal"
          defaultValue={transaction ? (Math.abs(transaction.amount) / 100).toFixed(2) : ''}
          aria-describedby={error ? 'amount-error' : undefined}
        />
        {error && (
          <small id="amount-error" className="field-error" role="alert">
            {error}
          </small>
        )}
      </label>
      <label>
        Type
        <select
          name="direction"
          defaultValue={transaction && transaction.amount > 0 ? 'in' : 'out'}
        >
          <option value="out">Money out</option>
          <option value="in">Money in</option>
        </select>
      </label>
      <label>
        Category
        <input name="category" list="categories" defaultValue={transaction?.category} />
      </label>
      <label>
        Account
        <input
          name="account"
          required
          list="accounts"
          defaultValue={transaction?.account ?? defaults.account}
        />
      </label>
      <label>
        Memo
        <input name="memo" defaultValue={transaction?.memo} />
      </label>
      <label>
        Status
        <select name="cleared" defaultValue={transaction?.cleared ?? 'Uncleared'}>
          <option>Uncleared</option>
          <option>Cleared</option>
          <option>Reconciled</option>
        </select>
      </label>
      <datalist id="payees">
        {suggestions.payees.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <datalist id="categories">
        {suggestions.categories.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <datalist id="accounts">
        {suggestions.accounts.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="actions">
        <button className="primary">{transaction ? 'Save changes' : 'Add'}</button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        {transaction && (
          <button type="button" className="danger" onClick={() => onDelete(transaction.id)}>
            Delete
          </button>
        )}
      </div>
    </form>
  )
}
