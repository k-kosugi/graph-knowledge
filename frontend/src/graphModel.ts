import type { Row } from './api'

export interface GNode {
  id: string
  label: string
  type?: string
  degree: number
}

export interface GEdge {
  id: string
  source: string
  target: string
  label: string
}

export interface GraphModel {
  nodes: GNode[]
  edges: GEdge[]
}

export interface Hints {
  types: Record<string, string>
  edges: { from: string; to: string; label: string }[]
}

const REL = /^(rel|relation|predicate|edge)\d*$/i
const TYPE = /^(.+)_type$/
const NOISE = /(^|_)(chunk|parent|evidence|ref|uid|confidence)(_|$)|_id$/i

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/** Reads node types and relations out of the aliases and MATCH patterns of a GQL query. */
export function analyzeGql(gql: string): Hints {
  const labelOfVar = new Map<string, string>()
  for (const m of gql.matchAll(/\(\s*(\w+)\s*:\s*`?(\w+)`?\s*\)/g)) labelOfVar.set(m[1], m[2])

  const aliasOfVar = new Map<string, string>()
  for (const m of gql.matchAll(/(\w+)\.name\s+AS\s+(\w+)/gi)) if (!aliasOfVar.has(m[1])) aliasOfVar.set(m[1], m[2])

  const types: Hints['types'] = {}
  for (const [v, alias] of aliasOfVar) {
    const label = labelOfVar.get(v)
    if (label) types[alias] = label
  }

  const edges: Hints['edges'] = []
  const pattern = /\(\s*(\w+)\s*(?::\s*`?\w+`?)?\s*\)\s*-\s*\[\s*\w*\s*:\s*`?(\w+)`?\s*\]\s*->\s*\(\s*(\w+)/g
  for (const m of gql.matchAll(pattern)) {
    const from = aliasOfVar.get(m[1])
    const to = aliasOfVar.get(m[3])
    if (from && to) edges.push({ from, to, label: m[2] })
  }
  return { types, edges }
}

/** Expands list-valued cells (COLLECT_LIST) into one row per element. */
function flatten(rows: Row[]): Row[] {
  return rows.flatMap((row) => {
    let out: Row[] = [row]
    for (const [key, value] of Object.entries(row)) {
      if (!Array.isArray(value)) continue
      out = out.flatMap((r) => (value.length ? value.map((v) => ({ ...r, [key]: v })) : [{ ...r, [key]: null }]))
    }
    return out
  })
}

/**
 * Turns GQL result rows into a graph.
 * - string columns are nodes; without hints, consecutive node columns are linked (n0 -> n1 -> n2 ...)
 * - hints (from analyzeGql) supply node types and the exact relations between columns
 * - columns named rel / relation / predicate / edge label the chain edges, "<node>_type" sets a node's type
 */
export function rowsToGraph(input: Row[], hints?: Hints): GraphModel {
  const rows = flatten(input)
  if (!rows.length) return { nodes: [], edges: [] }

  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const typeCol = new Map<string, string>()
  for (const c of cols) {
    const base = TYPE.exec(c)?.[1]
    if (base && cols.includes(base)) typeCol.set(base, c)
  }
  const typeCols = new Set(typeCol.values())
  const relCols = cols.filter((c) => REL.test(c))
  const nodeCols = cols.filter(
    (c) => !REL.test(c) && !typeCols.has(c) && !NOISE.test(c) && rows.some((r) => isString(r[c])),
  )

  const nodes = new Map<string, GNode>()
  const edges = new Map<string, GEdge>()

  const touch = (row: Row, col: string): string | undefined => {
    const label = row[col]
    if (!isString(label)) return undefined
    const tc = typeCol.get(col)
    const type = hints?.types[col] ?? (tc && isString(row[tc]) ? (row[tc] as string) : undefined)
    const id = `${type ?? ''}|${label}`
    if (!nodes.has(id)) nodes.set(id, { id, label, type, degree: 0 })
    return id
  }

  const link = (source: string | undefined, target: string | undefined, label: string) => {
    if (!source || !target) return
    const id = `${source}->${label}->${target}`
    if (edges.has(id)) return
    edges.set(id, { id, source, target, label })
    nodes.get(source)!.degree++
    nodes.get(target)!.degree++
  }

  const relations = hints?.edges.filter((e) => nodeCols.includes(e.from) && nodeCols.includes(e.to)) ?? []

  for (const row of rows) {
    const ids = new Map(nodeCols.map((c) => [c, touch(row, c)]))
    if (relations.length) {
      for (const e of relations) link(ids.get(e.from), ids.get(e.to), e.label)
    } else {
      nodeCols.slice(0, -1).forEach((c, i) => {
        const rc = relCols[i]
        link(ids.get(c), ids.get(nodeCols[i + 1]), rc && isString(row[rc]) ? (row[rc] as string) : '')
      })
    }
  }

  return { nodes: [...nodes.values()], edges: [...edges.values()] }
}
