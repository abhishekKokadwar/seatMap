import { useEffect, useState } from 'react'
import { H, W } from './layout'

/** Plan width that fills the hall's box: wide boxes get a wider hall instead of blank sides. */
export function useHallWidth() {
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [width, setWidth] = useState(W)
  useEffect(() => {
    if (!box) return
    const measure = () => {
      const tallest = parseFloat(getComputedStyle(box.querySelector('.hall')!).maxHeight)
      const fit = tallest ? (H * box.clientWidth) / tallest : W // no limit on small screens
      setWidth(Math.max(W, Math.round(fit / 20) * 20))
    }
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    window.addEventListener('resize', measure)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [box])
  return [setBox, width] as const
}
