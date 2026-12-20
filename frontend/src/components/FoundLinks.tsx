import { TriangleAlert, X } from 'lucide-react'
import { LINK_WORDS, type FoundLink } from '../lib/links'

type Props = {
  links: FoundLink[]
  /** Links whose names match no guest, or more than one. */
  skipped: FoundLink[]
  onRemove: (link: FoundLink) => void
}

const say = (l: FoundLink) => `${l.a} ${LINK_WORDS[l.kind]} ${l.b}`
const firm = (l: FoundLink) => l.kind === 'together' || l.kind === 'apart'

/** The rules and wishes the reader found, shown in the import preview so the planner can drop any. */
export function FoundLinks({ links, skipped, onRemove }: Props) {
  if (!links.length && !skipped.length) return null
  return (
    <div className="found-links">
      {links.length > 0 && (
        <>
          <h4>{links.length} {links.length === 1 ? 'rule or wish' : 'rules and wishes'} found</h4>
          <ul aria-label="Rules and wishes found">
            {links.map((l) => (
              <li key={`${l.kind}|${l.a}|${l.b}`} className={firm(l) ? 'firm' : undefined}>
                <span>
                  {say(l)}
                  {firm(l) ? <em> · rule</em> : <em> · wish</em>}
                </span>
                <button type="button" className="icon-button" aria-label={`Leave out: ${say(l)}`} onClick={() => onRemove(l)}>
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {skipped.length > 0 && (
        <p className="warn-text">
          <TriangleAlert size={16} aria-hidden />
          <span>
            Not matched to exactly one guest, so left out: {skipped.slice(0, 3).map(say).join('; ')}
            {skipped.length > 3 && ` and ${skipped.length - 3} more`}. Add these in Rules once the guests are in.
          </span>
        </p>
      )}
    </div>
  )
}
