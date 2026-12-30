const DAY_MS = 86_400_000

const toUtc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Builds an ISO date, or returns null if the parts are not a real calendar day. */
export function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  return real ? date.toISOString().slice(0, 10) : null
}

/** Today in the user's own time zone. */
export function today(): string {
  const now = new Date()
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())!
}

export const daysBetween = (from: string, to: string) =>
  Math.round((toUtc(to) - toUtc(from)) / DAY_MS)

export const addDays = (iso: string, days: number) => fromUtc(toUtc(iso) + days * DAY_MS)

/** Adds months, clamping to the month's last day. `anchorDay` restores e.g. the 31st after February. */
export function addMonths(iso: string, months: number, anchorDay = Number(iso.slice(8))): string {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7)) - 1 + months
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return fromUtc(Date.UTC(year, month, Math.min(anchorDay, lastDay)))
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' })
  return (iso: string) => formatter.format(toUtc(iso))
}

export const formatDate = format({ year: 'numeric', month: 'short', day: 'numeric' })
export const formatShortDate = format({ month: 'short', day: 'numeric' })
