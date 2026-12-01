import raw from '../../infra/ontology/patent-ontology.jsonld?raw'

export interface OntClass {
  id: string
  comment: string
}

export interface OntRelation {
  id: string
  from: string
  to: string
  comment: string
}

interface JsonLdNode {
  '@id': string
  '@type': string
  'rdfs:label'?: string
  'rdfs:comment'?: string
  'rdfs:domain'?: { '@id': string }
  'rdfs:range'?: { '@id': string }
}

const local = (iri: string) => iri.slice(iri.lastIndexOf('#') + 1)

const graph: JsonLdNode[] = JSON.parse(raw)['@graph']

export const classes: OntClass[] = graph
  .filter((n) => n['@type'] === 'owl:Class')
  .map((n) => ({ id: local(n['@id']), comment: n['rdfs:comment'] ?? '' }))

export const relations: OntRelation[] = graph
  .filter((n) => n['@type'] === 'owl:ObjectProperty')
  .map((n) => ({
    id: local(n['@id']),
    from: local(n['rdfs:domain']!['@id']),
    to: local(n['rdfs:range']!['@id']),
    comment: n['rdfs:comment'] ?? '',
  }))
