export const GRAPH_INDEX = import.meta.env.VITE_GRAPH_INDEX ?? 'patents-ks-graph-index'

export type Row = Record<string, unknown>

export interface GqlResult {
  rows: Row[]
  totalMs?: number
  documentsFetched?: number
}

export class GqlError extends Error {
  details: string[]

  constructor(message: string, details: string[] = []) {
    super(message)
    this.details = details
  }
}

interface Diagnostic {
  message?: string
  suggestions?: string[]
}

export interface AskQuery {
  gql?: string
  naturalLanguageQuery?: string
  count?: number
  elapsedMs?: number
}

export interface AskResult {
  results: { columns: string[]; rows: Row[] }[]
  queries: AskQuery[]
  planningMs?: number
  inputTokens?: number
  outputTokens?: number
}

export async function askQuestion(question: string, signal?: AbortSignal): Promise<AskResult> {
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question }),
    signal,
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new GqlError(body.error ?? `HTTP ${res.status}`)
  return body as AskResult
}

export async function runGql(gql: string, signal?: AbortSignal): Promise<GqlResult> {
  const res = await fetch(`/api/graph/${GRAPH_INDEX}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ gql }),
    signal,
  })

  const text = await res.text()
  let body: Record<string, unknown> = {}
  try {
    body = JSON.parse(text)
  } catch {
    throw new GqlError(`HTTP ${res.status}`, [text.slice(0, 300)])
  }

  const diagnostics = (body['@search.graphDiagnostics'] as Diagnostic[] | undefined) ?? []
  const details = diagnostics.flatMap((d) => [d.message, ...(d.suggestions ?? [])]).filter((m): m is string => !!m)

  if (!res.ok || body.error) {
    const err = body.error
    const message = typeof err === 'string' ? err : ((err as { message?: string } | undefined)?.message ?? `HTTP ${res.status}`)
    throw new GqlError(message, details.filter((d) => d !== message))
  }

  const stats = body['@search.graphStats'] as { totalMs?: number; documentsFetched?: number } | undefined
  return { rows: (body.value as Row[]) ?? [], totalMs: stats?.totalMs, documentsFetched: stats?.documentsFetched }
}
