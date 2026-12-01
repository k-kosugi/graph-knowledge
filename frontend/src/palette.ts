import { classes } from './ontology'

const pastel = [
  '#ffadad', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff',
  '#a0c4ff', '#bdb2ff', '#ffc6ff', '#b8f2e6', '#d7e3fc',
]

const byType = new Map(classes.map((c, i) => [c.id, pastel[i % pastel.length]]))

export const fallbackColor = '#cbd5e1'

export const typeColor = (type?: string) => (type ? (byType.get(type) ?? fallbackColor) : fallbackColor)

export const legend = [...byType.entries()].map(([type, color]) => ({ type, color }))
