import { useCallback, useEffect, useRef, useState } from 'react'
import logo from './assets/tidemark.svg'
import { loadLedger, saveLedger } from './lib/storage'
import { EMPTY_LEDGER, type Ledger } from './lib/types'
import { ImportPage } from './pages/ImportPage'
import { RecurringPage } from './pages/RecurringPage'
import { TransactionsPage } from './pages/TransactionsPage'

const PAGES = { transactions: 'Transactions', recurring: 'Recurring', import: 'Import' } as const
type Page = keyof typeof PAGES

const pageFromHash = (): Page => {
  const name = window.location.hash.replace(/^#\/?/, '')
  return name in PAGES ? (name as Page) : 'transactions'
}

function App() {
  const [page, setPage] = useState(pageFromHash)
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [problem, setProblem] = useState('')
  const saves = useRef(Promise.resolve())

  useEffect(() => {
    const onHashChange = () => setPage(pageFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    loadLedger().then(
      (saved) => setLedger(saved ?? EMPTY_LEDGER),
      () => {
        setLedger(EMPTY_LEDGER)
        setProblem('Saved data could not be opened in this browser. Changes may not be kept.')
      }
    )
  }, [])

  const update = useCallback((next: Ledger) => {
    setLedger(next)
    // Queued so that quick successive edits are written in order.
    saves.current = saves.current
      .then(() => saveLedger(next))
      .then(
        () => setProblem(''),
        () => setProblem('Your last change could not be saved in this browser.')
      )
  }, [])

  return (
    <>
      <header className="topbar">
        <a className="brand" href="#/transactions">
          <img src={logo} alt="" width="28" height="28" />
          Tidemark
        </a>
        <nav aria-label="Pages">
          {Object.entries(PAGES).map(([name, label]) => (
            <a key={name} href={`#/${name}`} aria-current={page === name ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
      </header>
      <main>
        {problem && (
          <p className="notice error" role="alert">
            {problem}
          </p>
        )}
        {ledger &&
          (page === 'recurring' ? (
            <RecurringPage ledger={ledger} onChange={update} />
          ) : page === 'import' ? (
            <ImportPage ledger={ledger} onChange={update} />
          ) : (
            <TransactionsPage ledger={ledger} onChange={update} />
          ))}
      </main>
    </>
  )
}

export default App
