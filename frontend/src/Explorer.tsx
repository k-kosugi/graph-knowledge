import type { ElementDefinition } from 'cytoscape'
import { useCallback, useMemo, useRef, useState } from 'react'
import { askQuestion, GqlError, runGql, type AskQuery, type Row } from './api'
import GraphCanvas, { type CanvasHandle, type CanvasSelection } from './GraphCanvas'
import { analyzeGql, rowsToGraph } from './graphModel'
import { fallbackColor, typeColor } from './palette'
import SidePanel from './SidePanel'

type Mode = 'ask' | 'gql'
type Pane = 'graph' | 'table'

const gqlPresets = [
  {
    name: '引用関係',
    gql: 'MATCH (a:Patent)-[r:`cites`]->(b:Patent)\nRETURN a.name AS citing, b.name AS cited\nLIMIT 100',
  },
  {
    name: '出願人',
    gql: 'MATCH (p:Patent)-[r:`assignedTo`]->(o:Organization)\nRETURN p.name AS patent, o.name AS applicant\nLIMIT 100',
  },
  {
    name: 'IPC 分類',
    gql: 'MATCH (p:Patent)-[r:`classifiedAs`]->(c:Classification)\nRETURN p.name AS patent, c.name AS ipc\nLIMIT 100',
  },
  {
    name: '請求項の依存',
    gql: 'MATCH (a:Claim)-[r:`dependsOnClaim`]->(b:Claim)\nRETURN a.name AS claim, b.name AS depends_on\nLIMIT 60',
  },
  {
    name: '製品と材料',
    gql: 'MATCH (p:Product)-[r:`containsMaterial`]->(m:Material)\nRETURN p.name AS product, m.name AS material\nLIMIT 80',
  },
  {
    name: '材料と特性',
    gql: 'MATCH (m:Material)-[r:`improvesProperty`]->(x:Property)\nRETURN m.name AS material, x.name AS property\nLIMIT 80',
  },
  {
    name: '実施例と材料',
    gql: 'MATCH (p:Patent)-[r1:`hasExample`]->(e:Example)-[r2:`usesMaterial`]->(m:Material)\nRETURN p.name AS patent, e.name AS example, m.name AS material\nLIMIT 80',
  },
]

const questions = [
  'NEXEON LIMITED が出願人の特許と、その IPC 分類を教えて',
  '引用関係にある特許を一覧にして',
  '特開2026-185808 の出願人と発明の対象物は?',
  'シリコンを含む製品と、その製品が奏する特性は?',
  'バインダー樹脂が向上させる特性は?',
]

interface Failure {
  message: string
  details: string[]
}

const cell = (v: unknown) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v))

export default function Explorer() {
  const [mode, setMode] = useState<Mode>('ask')
  const [question, setQuestion] = useState(questions[0])
  const [gql, setGql] = useState(gqlPresets[0].gql)
  const [pane, setPane] = useState<Pane>('graph')
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [shownGql, setShownGql] = useState('')
  const [queries, setQueries] = useState<AskQuery[]>([])
  const [elapsed, setElapsed] = useState<number | undefined>()
  const [ran, setRan] = useState(false)
  const [selected, setSelected] = useState<CanvasSelection>(null)
  const canvas = useRef<CanvasHandle>(null)
  const abort = useRef<AbortController | null>(null)

  const run = useCallback(
    async (m: Mode, input: string) => {
      abort.current?.abort()
      const controller = new AbortController()
      abort.current = controller
      setLoading(true)
      setFailure(null)
      setSelected(null)
      const started = performance.now()
      try {
        if (m === 'gql') {
          const result = await runGql(input, controller.signal)
          setRows(result.rows)
          setShownGql(input)
          setQueries([])
        } else {
          const result = await askQuestion(input, controller.signal)
          setRows(result.results[0]?.rows ?? [])
          setShownGql(result.queries[0]?.gql ?? '')
          setQueries(result.queries)
        }
        setElapsed(Math.round(performance.now() - started))
        setRan(true)
      } catch (e) {
        if (controller.signal.aborted) return
        setRows([])
        setFailure(
          e instanceof GqlError ? { message: e.message, details: e.details } : { message: String(e), details: [] },
        )
      } finally {
        if (abort.current === controller) setLoading(false)
      }
    },
    [],
  )

  const submit = () => {
    const input = mode === 'ask' ? question : gql
    if (input.trim() && !loading) void run(mode, input)
  }

  const graph = useMemo(() => rowsToGraph(rows, shownGql ? analyzeGql(shownGql) : undefined), [rows, shownGql])

  const elements = useMemo<ElementDefinition[]>(
    () => [
      ...graph.nodes.map((n) => ({
        data: {
          id: n.id,
          label: n.label,
          type: n.type,
          color: typeColor(n.type),
          size: 34 + Math.min(n.degree, 12) * 3,
        },
      })),
      ...graph.edges.map((e) => ({ data: { id: e.id, source: e.source, target: e.target, label: e.label } })),
    ],
    [graph],
  )

  const layout = useMemo(
    () => ({
      name: 'cose',
      animate: false,
      fit: true,
      padding: 60,
      nodeRepulsion: () => 14000,
      idealEdgeLength: () => 110,
      edgeElasticity: () => 80,
      gravity: 0.35,
      numIter: 1800,
      randomize: true,
    }),
    [],
  )

  const legend = useMemo(() => {
    const types = [...new Set(graph.nodes.map((n) => n.type ?? ''))]
    return types.map((t) => ({ type: t || 'その他', color: t ? typeColor(t) : fallbackColor }))
  }, [graph])

  const columns = useMemo(() => [...new Set(rows.flatMap((r) => Object.keys(r)))], [rows])
  const openInEditor = () => {
    setGql(shownGql)
    setMode('gql')
  }

  return (
    <div className="view explorer">
      <section className="query">
        <div className="seg">
          <button className={mode === 'ask' ? 'on' : ''} onClick={() => setMode('ask')}>
            自然言語
          </button>
          <button className={mode === 'gql' ? 'on' : ''} onClick={() => setMode('gql')}>
            GQL
          </button>
        </div>

        {mode === 'ask' ? (
          <>
            <label className="field-label">質問</label>
            <textarea
              value={question}
              rows={4}
              placeholder="例: NEXEON LIMITED の特許と IPC 分類を教えて"
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && submit()}
            />
            <div className="chips">
              {questions.map((q) => (
                <button key={q} className="chip-btn" onClick={() => setQuestion(q)}>
                  {q}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <label className="field-label">Graph Query (GQL)</label>
            <textarea
              className="mono"
              value={gql}
              rows={9}
              spellCheck={false}
              onChange={(e) => setGql(e.target.value)}
              onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && submit()}
            />
            <div className="chips">
              {gqlPresets.map((p) => (
                <button key={p.name} className="chip-btn" onClick={() => setGql(p.gql)}>
                  {p.name}
                </button>
              ))}
            </div>
            <p className="tip">
              述語(<code>`cites`</code> など)かノードのラベルの指定が必要です。文字列の列がノードになり、
              <code>RETURN</code> の順につながります。
            </p>
          </>
        )}

        <button className="run" onClick={submit} disabled={loading}>
          {loading ? '実行中…' : '実行'} <kbd>⌘↵</kbd>
        </button>

        {failure && (
          <div className="error">
            <strong>{failure.message}</strong>
            {failure.details.map((d, i) => (
              <p key={i}>{d}</p>
            ))}
          </div>
        )}

        {mode === 'ask' && queries.length > 0 && (
          <div className="generated">
            <div className="generated-head">
              <span>生成された GQL</span>
              <button onClick={openInEditor}>GQL で開く</button>
            </div>
            {queries.map((q, i) => (
              <pre key={i}>{q.gql}</pre>
            ))}
          </div>
        )}
      </section>

      <section className="stage">
        <div className="toolbar">
          <div className="seg small">
            <button className={pane === 'graph' ? 'on' : ''} onClick={() => setPane('graph')}>
              グラフ
            </button>
            <button className={pane === 'table' ? 'on' : ''} onClick={() => setPane('table')}>
              テーブル
            </button>
          </div>
          <span className="chip">ノード {graph.nodes.length}</span>
          <span className="chip">エッジ {graph.edges.length}</span>
          <span className="chip">行 {rows.length}</span>
          {elapsed !== undefined && <span className="chip">{(elapsed / 1000).toFixed(1)} 秒</span>}
          <span className="spacer" />
          {pane === 'graph' && (
            <>
              <button className="tool" onClick={() => canvas.current?.fit()}>
                全体表示
              </button>
              <button className="tool" onClick={() => canvas.current?.relayout()}>
                再配置
              </button>
            </>
          )}
        </div>

        {pane === 'graph' ? (
          <div className="graph-wrap">
            <GraphCanvas
              handle={canvas}
              elements={elements}
              variant="data"
              layout={layout}
              onSelect={setSelected}
            />
            {legend.length > 0 && (
              <div className="legend">
                {legend.map((l) => (
                  <span key={l.type}>
                    <i style={{ background: l.color }} />
                    {l.type}
                  </span>
                ))}
              </div>
            )}
            {!loading && graph.nodes.length === 0 && (
              <div className="empty">
                {ran && !failure
                  ? '該当するデータがありませんでした。'
                  : 'クエリを実行すると、ここにグラフが表示されます。'}
              </div>
            )}
            {loading && (
              <div className="loading">
                <div className="spinner" />
              </div>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c}>{cell(r[c])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SidePanel selected={selected} emptyHint="ノードやエッジをクリックすると、詳細と接続を表示します。" />
    </div>
  )
}
