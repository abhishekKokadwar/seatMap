import type { ReadGuest } from './api'

const quote = (cell: string) => (/[",]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)

/** Turn the extracted list into the "name, family, needs" lines the import preview understands. */
export function toLines(guests: ReadGuest[]): string {
  return guests
    .map((g) => {
      const needs = [
        g.wheelchair && 'wheelchair',
        g.needs_accessible && 'step-free',
        g.needs_warm && 'warm',
        g.needs_draught_free && 'no draught',
        !g.needs_warm && g.prefers_warm && 'likes warmth',
      ].filter((n): n is string => !!n)
      return [g.name, g.household, ...needs].map(quote).join(', ')
    })
    .join('\n')
}

const MAX_SIDE = 1600
const MAX_CHARS = 180_000 // base64, safely inside the 256 KB workflow input

/** Shrink a phone photo to a JPEG small enough to send, keeping handwriting readable. */
export async function shrinkPhoto(file: Blob): Promise<{ media_type: string; data: string }> {
  const bitmap = await createImageBitmap(file)
  let side = MAX_SIDE
  for (let attempt = 0; attempt < 6; attempt++, side = Math.round(side * 0.8)) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/jpeg', 0.75).split(',')[1]
    if (data.length <= MAX_CHARS) return { media_type: 'image/jpeg', data }
  }
  throw new Error('That photo is too large to send. Try a closer, smaller photo.')
}
