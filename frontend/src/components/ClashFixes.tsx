import { Wrench } from 'lucide-react'
import type { Fix } from '../lib/fixes'

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** One-click fixes for clashing rules. The solver has already checked each one makes seating possible. */
export function ClashFixes({ fixes, onFix }: { fixes: Fix[]; onFix: (rule: string) => void }) {
  return (
    <div className="clash-fixes">
      <h3>Any one of these fixes it, checked by the solver:</h3>
      <ul aria-label="Checked fixes">
        {fixes.map((f) => (
          <li key={f.rule}>
            <button type="button" className="secondary" onClick={() => onFix(f.rule)}>
              <Wrench size={16} aria-hidden /> {sentence(f.text)}, then seat again
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
