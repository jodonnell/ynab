import type { Ledger } from './types'

// IndexedDB rather than localStorage: years of transactions can pass localStorage's 5 MB limit.
const STORE = 'ledger'
const KEY = 'current'

const settle = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open('tidemark', 1)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  return settle(request)
}

export async function loadLedger(): Promise<Ledger | undefined> {
  const db = await open()
  try {
    return await settle<Ledger | undefined>(db.transaction(STORE).objectStore(STORE).get(KEY))
  } finally {
    db.close()
  }
}

export async function saveLedger(ledger: Ledger): Promise<void> {
  const db = await open()
  try {
    await new Promise<void>((resolve, reject) => {
      const write = db.transaction(STORE, 'readwrite')
      write.objectStore(STORE).put(ledger, KEY)
      write.oncomplete = () => resolve()
      write.onabort = () => reject(write.error)
      write.onerror = () => reject(write.error)
    })
  } finally {
    db.close()
  }
}
