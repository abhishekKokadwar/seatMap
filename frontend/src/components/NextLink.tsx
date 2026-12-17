import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'

/** The one main action of a setup step: carry on to the next. */
export const NextLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="button primary wide" href={href}>
    {children} <ArrowRight size={18} aria-hidden />
  </a>
)
