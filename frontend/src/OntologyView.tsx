import type { ElementDefinition } from 'cytoscape'
import { useMemo, useState } from 'react'
import GraphCanvas, { type CanvasSelection } from './GraphCanvas'
import { classes, relations } from './ontology'
import { typeColor } from './palette'
import SidePanel from './SidePanel'

export default function OntologyView() {
  const [selected, setSelected] = useState<CanvasSelection>(null)

  const elements = useMemo<ElementDefinition[]>(
    () => [
      ...classes.map((c) => ({
        data: { id: c.id, label: c.id, type: c.id, color: typeColor(c.id), comment: c.comment },
      })),
      ...relations.map((r) => ({
        data: { id: `rel:${r.id}`, source: r.from, target: r.to, label: r.id, comment: r.comment },
      })),
    ],
    [],
  )

  const layout = useMemo(
    () => ({
      name: 'concentric',
      animate: false,
      minNodeSpacing: 70,
      spacingFactor: 1.3,
      fit: true,
      padding: 50,
      concentric: (n: { id: () => string; neighborhood: (s: string) => { length: number } }) =>
        n.id() === 'Patent' ? 3 : n.neighborhood('node[id = "Patent"]').length > 0 ? 2 : 1,
      levelWidth: () => 1,
    }),
    [],
  )

  return (
    <div className="view">
      <div className="stage">
        <GraphCanvas elements={elements} variant="schema" layout={layout} onSelect={setSelected} />
        <div className="chip-bar">
          <span className="chip">クラス {classes.length}</span>
          <span className="chip">リレーション {relations.length}</span>
        </div>
      </div>
      <SidePanel selected={selected} emptyHint="ノードまたはエッジをクリックすると、オントロジーの説明を表示します。" />
    </div>
  )
}
