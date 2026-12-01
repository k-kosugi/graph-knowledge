import { useState } from 'react'
import './App.css'
import Explorer from './Explorer'
import OntologyView from './OntologyView'

type Tab = 'explorer' | 'ontology'

export default function App() {
  const [tab, setTab] = useState<Tab>('explorer')

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="6" cy="7" r="2.4" />
              <circle cx="18" cy="6" r="2.4" />
              <circle cx="12" cy="18" r="2.4" />
              <path d="M8 8l3 8M16.2 7.8L13.2 16M8.4 6.8l7.2-.6" />
            </svg>
          </span>
          <div>
            <h1>Patent Knowledge Graph</h1>
            <span className="sub">Foundry IQ entity graph</span>
          </div>
        </div>
        <nav className="tabs">
          <button className={tab === 'explorer' ? 'on' : ''} onClick={() => setTab('explorer')}>
            Explorer
          </button>
          <button className={tab === 'ontology' ? 'on' : ''} onClick={() => setTab('ontology')}>
            Ontology
          </button>
        </nav>
      </header>
      <main>{tab === 'explorer' ? <Explorer /> : <OntologyView />}</main>
    </div>
  )
}
