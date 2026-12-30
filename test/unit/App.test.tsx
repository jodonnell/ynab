import { IDBFactory } from 'fake-indexeddb'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import App from '../../src/App'

const go = (page: string) =>
  act(() => {
    window.location.hash = `#/${page}`
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })

const importSample = async () => {
  go('import')
  fireEvent.click(await screen.findByRole('button', { name: 'Use sample data' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Import \d+ transactions/ }))
  await screen.findByText(/^Imported/)
}

describe('App', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory()
    window.location.hash = ''
  })

  it('imports the sample, lists recurring costs, and keeps them after a reload', async () => {
    render(<App />)
    expect(await screen.findByText('No transactions yet')).toBeInTheDocument()
    await importSample()

    go('recurring')
    const active = screen.getByRole('region', { name: 'Active' })
    expect(within(active).getByText('Netflix')).toBeInTheDocument()
    const stopped = screen.getByRole('region', { name: 'Stopped' })
    fireEvent.click(within(stopped).getByText('Not recurring'))
    expect(screen.queryByRole('region', { name: 'Stopped' })).not.toBeInTheDocument()

    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    cleanup()
    render(<App />)
    expect(await screen.findByText('Marked not recurring (1)')).toBeInTheDocument()
  })

  it('has nothing new when the same file is imported twice', async () => {
    render(<App />)
    await importSample()
    fireEvent.click(screen.getByRole('button', { name: 'Use sample data' }))
    expect(await screen.findByRole('button', { name: 'Nothing new to import' })).toBeDisabled()
  })

  it('adds, edits and deletes a transaction', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add transaction' }))
    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    fill('Payee', 'Book Shop')
    fill('Amount', '12.50')
    fill('Account', 'Cash')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('cell', { name: '−$12.50' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Book Shop' }))
    fill('Amount', '20')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('cell', { name: '−$20.00' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Book Shop' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('No transactions yet')).toBeInTheDocument()
  })
})
