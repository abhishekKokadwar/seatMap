import { MAX_PLACES, type WeddingEvent } from './event'

/** Offer a single change only when one table can cover the entire shortfall. */
export function capacityFix({ guests, tables }: Pick<WeddingEvent, 'guests' | 'tables'>) {
  const wheel = guests.filter(g => g.wheelchair).length
  const spaces = Math.max(0, wheel - tables.reduce((n, t) => n + t.wheelchair_spaces, 0))
  const seats = Math.max(0, guests.length - wheel - tables.reduce((n, t) => n + t.seats, 0))
  if (!spaces && !seats) return null
  const options = tables.filter(t =>
    (!spaces || (t.accessible && t.wheelchair_spaces + spaces <= 4)) &&
    t.seats + t.wheelchair_spaces + spaces + seats <= MAX_PLACES)
  if (!options.length) return null
  const label = [
    spaces && spaces + ' wheelchair space' + (spaces === 1 ? '' : 's'),
    seats && seats + ' regular seat' + (seats === 1 ? '' : 's'),
  ].filter(Boolean).join(' and ')
  return { spaces, seats, options, label }
}
