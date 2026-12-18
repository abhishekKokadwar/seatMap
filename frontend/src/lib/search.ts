const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

// At most one insertion, deletion, substitution or neighbouring key swap.
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  if (a.length > b.length) return near(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1)
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}

export function searchGuests<T extends { name: string; household?: string }>(query: string, guests: T[]) {
  const q = normalize(query)
  if (!q) return guests
  const tokens = q.split(' ')
  const buckets: T[][] = [[], [], [], []]
  for (const guest of guests) {
    const name = normalize(guest.name)
    const label = normalize(name + ' ' + (guest.household ?? ''))
    if (name === q) buckets[0].push(guest)
    else if (name.startsWith(q)) buckets[1].push(guest)
    else if (label.includes(q)) buckets[2].push(guest)
    else {
      const words = label.split(/[^\p{L}\p{M}\p{N}]+/u)
      if (tokens.every(t => words.some(w => t === w || (t.length >= 4 && near(t, w))))) buckets[3].push(guest)
    }
  }
  return buckets.flat()
}
