// Only IDs and steps are retained for this tab. The event list supplies authorized names.
const key = 'seatmap.recent'
type Visit = { id: string; step: string }

export function recent(): Visit[] {
  try {
    const values: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    if (!Array.isArray(values)) return []
    return values.filter(v => v && typeof v.id === 'string' &&
      ['hall', 'guests', 'rules', 'seating'].includes(v.step)).slice(0, 3)
  } catch {
    return []
  }
}

export function remember(id: string, step: string) {
  const visits = [{ id, step }, ...recent().filter(v => v.id !== id)].slice(0, 3)
  try {
    sessionStorage.setItem(key, JSON.stringify(visits))
  } catch {
    // Storage is optional, including in private browsing.
  }
}
