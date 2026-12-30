// "Coming from ATLAS.ti": table of equivalents (what is there → where it is here and what changes), with a button
// to go to each place. It comes from the same table the ⌘K search uses (equivalences.ts).

import { ArrowRight, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { EQUIVALENCES, placeOf, searchEquivalences, type Equivalence } from './equivalences.ts'
import { tr } from '../i18n.ts'
import { MOD } from './keys.ts'

export function Equivalences({ focus, onOpen }: { focus?: string; onOpen: (e: Equivalence) => void }) {
  const [q, setQ] = useState('')
  const rows = q.trim() ? searchEquivalences(q) : EQUIVALENCES

  // When arriving from ⌘K for something that does not exist, show that row.
  useEffect(() => {
    if (focus) document.getElementById(`eq-${focus}`)?.scrollIntoView({ block: 'center' })
  }, [focus])

  return (
    <div className="report equivalences">
      <header className="report-head">
        <p className="eyebrow">{tr('Help', 'Ayuda')}</p>
        <h1>{tr('Coming from ATLAS.ti', 'Vengo de ATLAS.ti')}</h1>
        <p className="muted">
          {tr('Where to find everything you used there. You can also type the ATLAS.ti name in the search (', 'Dónde quedó cada cosa que usabas allá. También puedes escribir el nombre de ATLAS.ti en la búsqueda (')}<kbd>{MOD}K</kbd>{tr('): “Query Tool” brings you to Find quotes.', '): «Query Tool» te trae a Buscar citas.')}
        </p>
      </header>

      <section className="card">
        <h2>{tr('What changes in general', 'Lo que cambia en general')}</h2>
        <ul className="equiv-general">
          <li>
            <strong>{tr('Everything can be undone', 'Todo se deshace')}</strong> {tr('with', 'con')} <kbd>{MOD}Z</kbd>{tr(", including merging codes, auto-coding or bringing in another coder's work, and every change stays in History.", ', también fusionar códigos, autocodificar o traer el trabajo de otro codificador, y cada cambio queda en el Historial.')}
          </li>
          <li>
            <strong>{tr('It saves on its own', 'Se guarda solo')}</strong>{tr(', in this browser. To take the project with you or keep a safe copy: Export → Whole project (.qdpx), the standard format that ATLAS.ti also uses.', ', en este navegador. Para llevarte el proyecto o tener una copia a salvo: Exportar → Proyecto completo (.qdpx), el formato estándar que también usa ATLAS.ti.')}
          </li>
          <li>
            <strong>{tr('The AI runs on this computer', 'La IA corre en este computador')}</strong> {tr('(transcribing, suggesting codes, searching by meaning) and only when you ask for it: the interviews are not sent over the internet.', '(transcribir, sugerir códigos, buscar por significado) y solo cuando la pides: las entrevistas no salen a internet.')}
          </li>
          <li>
            <strong>{tr('There are no managers in separate windows', 'No hay administradores en ventanas aparte')}</strong>{tr(': everything has its own tab and', ': cada cosa tiene su pestaña y')} <kbd>{MOD}K</kbd> {tr('takes you anywhere.', 'lleva a cualquier parte.')}
          </li>
        </ul>
      </section>

      <section className="card">
        <div className="filter-wrap equiv-filter">
          <Search size={14} />
          <input className="filter" placeholder={tr('Filter: Query Tool, comments, network…', 'Filtrar: Query Tool, comentarios, red…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {rows.length === 0 ? (
          <p className="muted small">{tr(<>Nothing matches “{q}”. If you are looking for something that is not in the table, try {MOD}K.</>, <>Nada coincide con «{q}». Si buscas algo que no está en la tabla, prueba con {MOD}K.</>)}</p>
        ) : (
          <div className="table-wrap">
            <table className="equiv-table">
              <thead>
                <tr>
                  <th>{tr('In ATLAS.ti', 'En ATLAS.ti')}</th>
                  <th>{tr('Here', 'Aquí')}</th>
                  <th>{tr('Where, and what changes', 'Dónde y qué cambia')}</th>
                  <th aria-label={tr('Go', 'Ir')} />
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const missing = 'none' in e.spot
                  const where = missing ? '' : placeOf(e)
                  return (
                    <tr key={e.id} id={`eq-${e.id}`} className={`${focus === e.id ? 'on' : ''}${missing ? ' equiv-missing' : ''}`}>
                      <td className="equiv-atlas">{e.atlas}</td>
                      <td className="equiv-here">{missing ? <span className="equiv-none">{tr('Not available yet', 'Todavía no existe')}</span> : e.here}</td>
                      <td>
                        {where && where !== e.here && <span className="equiv-where">{where}</span>}
                        <span className="equiv-note">{e.note}</span>
                      </td>
                      <td className="equiv-go">
                        {!missing && (
                          <button className="ghost small" onClick={() => onOpen(e)} title={tr(`Go to ${e.here}`, `Ir a ${e.here}`)}>
                            {tr('Go', 'Ir')} <ArrowRight size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
