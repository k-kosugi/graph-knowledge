import type { CanvasSelection } from './GraphCanvas'
import { typeColor } from './palette'

interface Props {
  selected: CanvasSelection
  emptyHint: string
}

export default function SidePanel({ selected, emptyHint }: Props) {
  return (
    <aside className="side">
      {!selected && <p className="hint">{emptyHint}</p>}

      {selected?.kind === 'node' && (
        <>
          <div className="eyebrow">
            <span className="dot" style={{ background: typeColor(selected.type) }} />
            {selected.type ?? 'Node'}
          </div>
          <h2>{selected.label}</h2>
          {selected.comment && <p className="muted">{selected.comment}</p>}
          {selected.links.length > 0 && (
            <>
              <h3>接続 ({selected.links.length})</h3>
              <ul className="links">
                {selected.links.map((l, i) => (
                  <li key={i}>
                    <span className="rel">{l.dir === 'out' ? `${l.rel} →` : `← ${l.rel}`}</span>
                    <span>{l.other}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {selected?.kind === 'edge' && (
        <>
          <div className="eyebrow">Relation</div>
          <h2>{selected.label || '(無名)'}</h2>
          <p className="path">
            {selected.from} <span>→</span> {selected.to}
          </p>
          {selected.comment && <p className="muted">{selected.comment}</p>}
        </>
      )}
    </aside>
  )
}
