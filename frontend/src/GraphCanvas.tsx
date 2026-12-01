import cytoscape, { type ElementDefinition, type LayoutOptions } from 'cytoscape'
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'

export interface Link {
  rel: string
  other: string
  dir: 'out' | 'in'
}

export type CanvasSelection =
  | { kind: 'node'; id: string; label: string; type?: string; comment?: string; links: Link[] }
  | { kind: 'edge'; label: string; from: string; to: string; comment?: string }
  | null

export interface CanvasHandle {
  fit: () => void
  relayout: () => void
}

interface Props {
  elements: ElementDefinition[]
  variant: 'schema' | 'data'
  layout: LayoutOptions
  onSelect: (s: CanvasSelection) => void
  handle?: Ref<CanvasHandle>
}

const text = '#e6ebf5'
const edgeColor = '#4b5b7c'
const canvasBg = '#0b1020'
const accent = '#7c9cff'

const styles = (variant: Props['variant']): cytoscape.StylesheetJson => [
  {
    selector: 'node',
    style: {
      label: 'data(label)',
      'background-color': 'data(color)',
      'border-width': 2,
      'border-color': 'data(color)',
      'border-opacity': 0.5,
      'font-size': variant === 'schema' ? 13 : 11,
      'font-weight': 600,
      'text-wrap': 'wrap',
      'text-max-width': variant === 'schema' ? '80px' : '120px',
      ...(variant === 'schema'
        ? { color: '#1e293b', 'text-valign': 'center', 'text-halign': 'center', width: 88, height: 88 }
        : {
            color: text,
            'text-valign': 'bottom',
            'text-margin-y': 6,
            'text-outline-color': canvasBg,
            'text-outline-width': 3,
            width: 'data(size)',
            height: 'data(size)',
          }),
    },
  },
  {
    selector: 'edge',
    style: {
      label: 'data(label)',
      'curve-style': 'bezier',
      'control-point-step-size': 40,
      'target-arrow-shape': 'triangle',
      'line-color': edgeColor,
      'target-arrow-color': edgeColor,
      width: 1.5,
      'arrow-scale': 0.9,
      'font-size': 9,
      color: '#9aa7c2',
      'text-background-color': canvasBg,
      'text-background-opacity': 1,
      'text-background-padding': '2px',
      'text-rotation': 'autorotate',
    },
  },
  { selector: '.faded', style: { opacity: 0.12 } },
  { selector: '.hl', style: { 'line-color': accent, 'target-arrow-color': accent, 'z-index': 10 } },
  { selector: 'node.hl', style: { 'border-width': 4, 'border-color': accent, 'border-opacity': 1 } },
  { selector: 'node:selected', style: { 'border-width': 4, 'border-color': '#ffffff', 'border-opacity': 1 } },
  { selector: 'edge:selected', style: { 'line-color': '#ffffff', 'target-arrow-color': '#ffffff' } },
]

export default function GraphCanvas({ elements, variant, layout, onSelect, handle }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const cyRef = useRef<cytoscape.Core | null>(null)
  const layoutRef = useRef(layout)
  const onSelectRef = useRef(onSelect)

  useEffect(() => {
    layoutRef.current = layout
    onSelectRef.current = onSelect
  })

  useImperativeHandle(handle, () => ({
    fit: () => cyRef.current?.fit(undefined, 50),
    relayout: () => cyRef.current?.layout({ ...layoutRef.current, randomize: true } as LayoutOptions).run(),
  }))

  useEffect(() => {
    const cy = cytoscape({
      container: ref.current,
      elements,
      style: styles(variant),
      layout,
      wheelSensitivity: 0.25,
      minZoom: 0.1,
      maxZoom: 3,
    })
    cyRef.current = cy

    const clear = () => cy.elements().removeClass('faded hl')

    cy.on('tap', 'node', (e) => {
      const node = e.target
      const d = node.data()
      const hood = node.closedNeighborhood()
      clear()
      cy.elements().not(hood).addClass('faded')
      hood.edges().addClass('hl')
      const links: Link[] = node
        .connectedEdges()
        .map((edge: cytoscape.EdgeSingular) => {
          const out = edge.source().id() === node.id()
          const other = out ? edge.target() : edge.source()
          return { rel: edge.data('label') as string, other: other.data('label') as string, dir: out ? 'out' : 'in' } as Link
        })
      onSelectRef.current({ kind: 'node', id: d.id, label: d.label, type: d.type, comment: d.comment, links })
    })

    cy.on('tap', 'edge', (e) => {
      const edge = e.target
      clear()
      edge.addClass('hl')
      onSelectRef.current({
        kind: 'edge',
        label: edge.data('label'),
        from: edge.source().data('label'),
        to: edge.target().data('label'),
        comment: edge.data('comment'),
      })
    })

    cy.on('tap', (e) => {
      if (e.target === cy) {
        clear()
        onSelectRef.current(null)
      }
    })

    const observer = new ResizeObserver(() => {
      cy.resize()
    })
    observer.observe(ref.current!)

    return () => {
      observer.disconnect()
      cy.destroy()
      cyRef.current = null
    }
  }, [elements, variant, layout])

  return <div ref={ref} className="canvas" />
}
