import type { Currency } from './types'

/**
 * Parses an amount as YNAB writes it ("$1,234.50", "1.234,50 €", "RM378.00", 8.76) into
 * hundredths. Returns null when there is no number in it.
 */
export function parseAmount(text: string): number | null {
  const match = /\d(?:[\d.,'\s]*\d)?/.exec(text)
  if (!match) return null
  const number = match[0]
  // A final separator followed by one or two digits is the decimal mark; all others are grouping.
  const decimal = /[.,](\d{1,2})$/.exec(number)
  const whole = (decimal ? number.slice(0, decimal.index) : number).replace(/\D/g, '')
  const cents = Number(whole || 0) * 100 + Number((decimal?.[1] ?? '').padEnd(2, '0'))
  return /[-−(]/.test(text.slice(0, match.index)) ? -cents : cents
}

/** Reads the currency symbol and decimal style off a sample amount. */
export function detectCurrency(sample: string): Currency {
  const match = /^([^\d]*)([\d.,'\s]*\d)(.*)$/.exec(sample.trim())
  if (!match) return { prefix: '', suffix: '', decimalComma: false }
  return {
    prefix: match[1].replace(/[-−(]/g, ''),
    suffix: match[3].replace(/\)/g, ''),
    decimalComma: /,\d{1,2}$/.test(match[2]),
  }
}

const formatters = new Map<string, Intl.NumberFormat>()

export function formatMoney(cents: number, currency: Currency): string {
  const locale = currency.decimalComma ? 'de-DE' : 'en-US'
  let formatter = formatters.get(locale)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    formatters.set(locale, formatter)
  }
  const sign = cents < 0 ? '−' : ''
  return `${sign}${currency.prefix}${formatter.format(Math.abs(cents) / 100)}${currency.suffix}`
}
