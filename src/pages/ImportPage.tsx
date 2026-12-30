import { useMemo, useState, type DragEvent } from 'react'
import { formatDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import type { Ledger } from '../lib/types'
import {
  ImportError,
  newTransactions,
  parseRegister,
  readExportFile,
  type DateOrder,
  type ParsedRegister,
} from '../lib/ynabImport'

interface Props {
  ledger: Ledger
  onChange: (ledger: Ledger) => void
}

interface Pending {
  name: string
  text: string
  parsed: ParsedRegister
}

const loadSample = async () => (await import('../assets/sample-ynab-register.csv?raw')).default

export function ImportPage({ ledger, onChange }: Props) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)

  const preview = (name: string, text: string, order?: DateOrder) => {
    const parsed = parseRegister(text, order)
    if (parsed.transactions.length === 0) {
      throw new ImportError('No transactions could be read from that file.')
    }
    setPending({ name, text, parsed })
  }

  const attempt = async (action: () => Promise<void>) => {
    setError('')
    setDone(null)
    setPending(null)
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof ImportError ? cause.message : 'That file could not be read.')
    }
  }

  const openFile = (file: File | undefined) => {
    if (!file) return
    void attempt(async () => {
      preview(file.name, readExportFile(new Uint8Array(await file.arrayBuffer())))
    })
  }

  const openSample = () => attempt(async () => preview('Sample data', await loadSample()))

  const downloadSample = () =>
    attempt(async () => {
      const url = URL.createObjectURL(new Blob([await loadSample()], { type: 'text/csv' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'Sample Plan - Register.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })

  const drop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    openFile(event.dataTransfer.files[0])
  }

  const finish = (next: Ledger, added: number) => {
    onChange(next)
    setPending(null)
    setDone(added)
  }

  return (
    <>
      <h1>Import</h1>

      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {done !== null && (
        <p className="notice" role="status">
          Imported {done.toLocaleString()} {done === 1 ? 'transaction' : 'transactions'}.{' '}
          <a href="#/recurring">See recurring costs</a>
        </p>
      )}

      {pending ? (
        <Preview
          pending={pending}
          ledger={ledger}
          onOrder={(order) => preview(pending.name, pending.text, order)}
          onFinish={finish}
          onCancel={() => setPending(null)}
        />
      ) : (
        <>
          <label
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
          >
            <strong>Choose your YNAB export</strong>
            <span>Drop the zip here, or the Register.csv from inside it</span>
            <input
              type="file"
              accept=".zip,.csv,.tsv,text/csv"
              onChange={(event) => {
                openFile(event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </label>

          <div className="columns">
            <section>
              <h2>Getting your file from YNAB</h2>
              <ol>
                <li>Open YNAB in a web browser.</li>
                <li>Click your plan’s name in the top left corner.</li>
                <li>Choose the export option to download a zip.</li>
              </ol>
              <p className="muted">
                Your transactions stay in this browser. Nothing is uploaded, and the plan file is
                ignored.
              </p>
            </section>
            <section>
              <h2>Just looking?</h2>
              <p>
                Try 18 months of made-up transactions in YNAB’s export format, with subscriptions,
                bills and a few surprises.
              </p>
              <div className="actions">
                <button onClick={openSample}>Use sample data</button>
                <button className="link" onClick={downloadSample}>
                  Download it as a CSV
                </button>
              </div>
            </section>
          </div>
        </>
      )}
    </>
  )
}

interface PreviewProps {
  pending: Pending
  ledger: Ledger
  onOrder: (order: DateOrder) => void
  onFinish: (ledger: Ledger, added: number) => void
  onCancel: () => void
}

function Preview({ pending, ledger, onOrder, onFinish, onCancel }: PreviewProps) {
  const { parsed, name } = pending
  const { transactions, currency, skipped } = parsed
  const fresh = useMemo(() => newTransactions(ledger, parsed), [ledger, parsed])
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')

  const hasData = ledger.transactions.length > 0
  const dates = transactions.map((transaction) => transaction.date).sort()
  const accounts = new Set(transactions.map((transaction) => transaction.account))
  const replace = !hasData || mode === 'replace'
  const count = replace ? transactions.length : fresh.length

  const confirm = () =>
    onFinish(
      replace
        ? { transactions, currency, dismissed: hasData ? ledger.dismissed : [] }
        : { ...ledger, currency, transactions: [...ledger.transactions, ...fresh] },
      count
    )

  return (
    <section className="panel" aria-label="Import preview">
      <h2>{name}</h2>
      <p>
        {transactions.length.toLocaleString()} transactions in {accounts.size}{' '}
        {accounts.size === 1 ? 'account' : 'accounts'}, from {formatDate(dates[0])} to{' '}
        {formatDate(dates[dates.length - 1])}.
      </p>

      {parsed.ambiguousDates && (
        <label className="inline">
          These dates could be read two ways. They are written
          <select
            value={parsed.dateOrder}
            onChange={(event) => onOrder(event.target.value as DateOrder)}
          >
            <option value="mdy">month first</option>
            <option value="dmy">day first</option>
          </select>
        </label>
      )}

      {skipped.length > 0 && (
        <details>
          <summary>
            {skipped.length} {skipped.length === 1 ? 'row' : 'rows'} can’t be read and will be left
            out
          </summary>
          <ul>
            {skipped.slice(0, 20).map(({ row, reason }) => (
              <li key={row}>
                Row {row}: {reason}
              </li>
            ))}
          </ul>
        </details>
      )}

      <table className="register sample">
        <tbody>
          {transactions.slice(0, 5).map((transaction) => (
            <tr key={transaction.id}>
              <td className="date">{formatDate(transaction.date)}</td>
              <td className="payee">{transaction.payee}</td>
              <td className="category">{transaction.category}</td>
              <td className="number money">{formatMoney(transaction.amount, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {hasData && (
        <fieldset>
          <legend>
            You already have {ledger.transactions.length.toLocaleString()} transactions
          </legend>
          <label>
            <input
              type="radio"
              name="mode"
              checked={mode === 'merge'}
              onChange={() => setMode('merge')}
            />
            Add the {fresh.length.toLocaleString()} new ones and keep everything else
          </label>
          <label>
            <input
              type="radio"
              name="mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
            />
            Replace everything with this file, including edits you made here
          </label>
        </fieldset>
      )}

      <div className="actions">
        <button className="primary" onClick={confirm} disabled={count === 0}>
          {count === 0 ? 'Nothing new to import' : `Import ${count.toLocaleString()} transactions`}
        </button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </section>
  )
}
