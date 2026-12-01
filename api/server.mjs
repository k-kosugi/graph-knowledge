import { DefaultAzureCredential } from '@azure/identity'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const port = Number(process.env.PORT ?? 8080)
const staticDir = process.env.STATIC_DIR ?? join(import.meta.dirname, 'public')
const searchEndpoint = process.env.SEARCH_ENDPOINT
const apiVersion = process.env.SEARCH_API_VERSION ?? '2026-11-01-preview'
const knowledgeBase = process.env.KNOWLEDGE_BASE ?? 'patents-kb'
const knowledgeSource = process.env.KNOWLEDGE_SOURCE ?? 'patents-ks'
const maxBodyBytes = 64 * 1024

// AZURE_CLIENT_ID selects the user-assigned managed identity on ACA; locally it falls back to az login.
const credential = new DefaultAzureCredential()

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
}

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

const readBody = async (req) => {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) throw new Error('payload too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

const readJson = async (req) => {
  try {
    return JSON.parse(await readBody(req))
  } catch {
    return undefined
  }
}

const callSearch = async (path, body) => {
  const { token } = await credential.getToken('https://search.azure.com/.default')
  const upstream = await fetch(`${searchEndpoint}${path}?api-version=${apiVersion}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: upstream.status, contentType: upstream.headers.get('content-type'), text: await upstream.text() }
}

// POST /api/graph/<index> with {"gql": "..."} -> Search search.graph, authenticated as the app identity.
const proxyGraph = async (req, res, index) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
  if (!searchEndpoint) return send(res, 500, { error: 'SEARCH_ENDPOINT is not set' })

  const gql = (await readJson(req))?.gql
  if (typeof gql !== 'string' || !gql.trim()) return send(res, 400, { error: 'gql is required' })

  try {
    const r = await callSearch(`/indexes('${index}')/docs/search.graph`, { gql })
    res.writeHead(r.status, { 'content-type': r.contentType ?? 'application/json' })
    res.end(r.text)
  } catch (err) {
    console.error(err)
    send(res, 502, { error: 'upstream request failed' })
  }
}

const parseJson = (value) => {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

// Flattens the knowledge base answer into { results: [{columns, rows}], queries: [{gql, ...}] }.
const summarizeRetrieval = (body) => {
  const text = body.response?.[0]?.content?.[0]?.text
  const items = Array.isArray(parseJson(text)) ? parseJson(text) : []
  const results = items
    .map((item) => parseJson(item.content))
    .filter((c) => c && Array.isArray(c.rows))
    .map((c) => ({ columns: c.columns ?? [], rows: c.rows }))

  const activity = body.activity ?? []
  const queries = activity
    .filter((a) => a.type === 'graphSearch')
    .map((a) => ({
      gql: a.graphSearchArguments?.gql,
      naturalLanguageQuery: a.graphSearchArguments?.naturalLanguageQuery,
      count: a.count,
      elapsedMs: a.elapsedMs,
    }))
  const planning = activity.find((a) => a.type === 'modelQueryPlanning')

  return {
    results,
    queries,
    planningMs: planning?.elapsedMs,
    inputTokens: planning?.inputTokens,
    outputTokens: planning?.outputTokens,
  }
}

// POST /api/ask with {"question": "..."} -> knowledge base retrieve (the model writes the GQL).
const ask = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
  if (!searchEndpoint) return send(res, 500, { error: 'SEARCH_ENDPOINT is not set' })

  const question = (await readJson(req))?.question
  if (typeof question !== 'string' || !question.trim() || question.length > 1000) {
    return send(res, 400, { error: 'question is required (up to 1000 characters)' })
  }

  try {
    const r = await callSearch(`/knowledgebases('${knowledgeBase}')/retrieve`, {
      messages: [{ role: 'user', content: [{ type: 'text', text: question }] }],
      includeActivity: true,
      outputMode: 'extractiveData',
      maxRuntimeInSeconds: 90,
      knowledgeSourceParams: [
        {
          kind: 'azureBlob',
          knowledgeSourceName: knowledgeSource,
          includeReferences: true,
          includeReferenceSourceData: false,
          failOnError: true,
          graphParameters: { includeQuery: true },
        },
      ],
    })
    const body = parseJson(r.text)
    if (r.status >= 400 || !body || body.error) {
      return send(res, r.status >= 400 ? r.status : 502, { error: body?.error?.message ?? 'retrieval failed' })
    }
    send(res, 200, summarizeRetrieval(body))
  } catch (err) {
    console.error(err)
    send(res, 502, { error: 'upstream request failed' })
  }
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')

  if (pathname === '/api/health') return send(res, 200, { status: 'ok' })

  if (pathname === '/api/ask') return ask(req, res)

  const graph = pathname.match(/^\/api\/graph\/([A-Za-z0-9_-]{1,128})$/)
  if (graph) return proxyGraph(req, res, graph[1])

  if (pathname.startsWith('/api/')) return send(res, 404, { error: 'not found' })

  // Resolve inside staticDir only; fall back to index.html for SPA routes.
  const requested = normalize(join(staticDir, pathname))
  const file =
    requested.startsWith(staticDir) && existsSync(requested) && statSync(requested).isFile()
      ? requested
      : join(staticDir, 'index.html')

  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
}).listen(port, () => console.log(`listening on ${port}`))
