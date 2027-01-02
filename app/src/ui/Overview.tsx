// Project overview: name and description, figures, next steps, the most used codes and, if it was imported,
// the import report.

import { plainNotes } from '../store/study.ts'
import { ArrowRight, ArrowRightLeft, Check } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { onePerPassage } from '../analysis/passages.ts'
import type { Project } from '../qdpx/model.ts'
import { cmdUpdateProject } from '../store/commands.ts'
import { DraftInput, DraftTextarea, type Edit } from './edit.tsx'
import { codeColor, plural, selectionsByCode } from './helpers.ts'
import type { Go } from './nav.ts'
import { Backups, type BackupsApi } from './Backups.tsx'
import { Report } from './Report.tsx'
import { locale, tr } from '../i18n.ts'

export function Overview({
  p,
  go,
  edit,
  justImported,
  backups,
  section,
}: {
  p: Project
  go: Go
  edit: Edit
  justImported: boolean
  backups: BackupsApi
  /** part of the overview to scroll down to when opening it */
  section?: 'copias'
}) {
  const byCode = useMemo(() => selectionsByCode(onePerPassage(p)), [p])
  const quotes = Object.values(onePerPassage(p).selections).filter((q) => q.anchor.kind !== 'whole')
  const coded = quotes.filter((q) => q.codingIds.length > 0).length
  const docs = p.sourceOrder.map((id) => p.sources[id])
  const docsWithQuotes = docs.filter((s) => s.selectionIds.some((id) => p.selections[id] && p.selections[id].anchor.kind !== 'whole')).length
  const top = Object.values(p.codes)
    .map((c) => ({ c, n: byCode.get(c.id)?.length ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 10)
  const max = top[0]?.n ?? 1
  const imported = p.report.kind !== 'nuevo'
  const fromNvivo = /nvivo/i.test(p.origin)

  useEffect(() => {
    if (section === 'copias') document.getElementById('copias-de-seguridad')?.scrollIntoView({ block: 'start' })
  }, [section])

  const steps = [
    { done: docs.length > 0, text: tr('Add your interviews or documents', 'Agrega tus entrevistas o documentos'), action: () => go({ tab: 'documentos', add: true }), cta: tr('Add documents', 'Agregar documentos') },
    { done: coded > 0, text: tr('Select passages and code them', 'Selecciona fragmentos y codifícalos'), action: () => go({ tab: 'documentos' }), cta: tr('Go to documents', 'Ir a los documentos') },
    { done: plainNotes(p).length > 0, text: tr('Write memos with your ideas as you analyze', 'Escribe memos con tus ideas mientras analizas'), action: () => go({ tab: 'memos' }), cta: tr('Go to memos', 'Ir a memos') },
    { done: false, text: tr('Compare codes across documents and groups', 'Compara códigos entre documentos y grupos'), action: () => go({ tab: 'analisis', view: 'tabla' }), cta: tr('Open analysis', 'Abrir el análisis') },
    { done: false, text: tr('Export reports to Word or Excel', 'Exporta informes a Word o Excel'), action: () => go({ tab: 'analisis', view: 'informes' }), cta: tr('See reports', 'Ver informes') },
  ]
  const nextStep = steps.findIndex((s) => !s.done)

  const stat = (n: number, label: string, onClick: () => void) => (
    <button className="count" onClick={onClick}>
      <span className="count-n">{n.toLocaleString(locale)}</span>
      <span className="count-l">{label}</span>
    </button>
  )

  // Just imported, the report goes at the top: the first thing you want to know is whether everything arrived.
  const importDetails = imported && (
    <details className="card import-details" open={justImported}>
      <summary>
        {tr('Import report', 'Informe de importación')} <span className="muted small">· {p.report.fileName}</span>
      </summary>
      <Report project={p} embedded onExplore={() => go({ tab: 'documentos' })} />
    </details>
  )

  return (
    <div className="report overview">
      <header className="report-head">
        <p className="eyebrow">{tr('Project', 'Proyecto')}{p.created ? tr(` · created on ${new Date(p.created).toLocaleDateString(locale)}`, ` · creado el ${new Date(p.created).toLocaleDateString(locale)}`) : ''}</p>
        <DraftInput key={p.name} className="title-edit big" value={p.name} required onCommit={(v) => edit.run(cmdUpdateProject(p, { name: v }))} />
        <DraftTextarea
          className="definition-edit"
          value={p.description ?? ''}
          placeholder={tr('Research question, objective, project notes…', 'Pregunta de investigación, objetivo, notas del proyecto…')}
          rows={2}
          onCommit={(v) => edit.run(cmdUpdateProject(p, { description: v }))}
        />
        {imported && !fromNvivo && (
          <button className="linkish small from-atlas" onClick={() => go({ tab: 'equivalencias' })}>
            <ArrowRightLeft size={13} /> {tr('Coming from ATLAS.ti? See where everything is', '¿Vienes de ATLAS.ti? Mira dónde quedó cada cosa')}
          </button>
        )}
      </header>

      {justImported && importDetails}

      <section className="stat-grid">
        {stat(docs.length, tr('Documents', 'Documentos'), () => go({ tab: 'documentos' }))}
        {stat(quotes.length, tr('Quotes', 'Citas'), () => go({ tab: 'analisis', view: 'citas' }))}
        {stat(Object.keys(p.codes).length, tr('Codes', 'Códigos'), () => go({ tab: 'codigos' }))}
        {stat(plainNotes(p).length, 'Memos', () => go({ tab: 'memos' }))}
        {stat(Object.keys(p.sets).length, tr('Groups', 'Grupos'), () => go({ tab: 'grupos' }))}
      </section>

      {quotes.length > 0 && (
        <section className="card progress-card">
          <Progress label={tr('Quotes with a code', 'Citas con código')} n={coded} of={quotes.length} detail={tr(`${plural(coded, 'quote')} of ${quotes.length.toLocaleString(locale)}`, `${plural(coded, 'cita')} de ${quotes.length.toLocaleString(locale)}`)} />
          <Progress label={tr('Documents worked on', 'Documentos trabajados')} n={docsWithQuotes} of={docs.length} detail={tr(`${docsWithQuotes} of ${plural(docs.length, 'document')} with quotes`, `${docsWithQuotes} de ${plural(docs.length, 'documento')} con citas`)} />
        </section>
      )}

      {nextStep !== -1 && nextStep < 3 && (
        <section className="card">
          <h2>{tr('Next steps', 'Próximos pasos')}</h2>
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={i} className={s.done ? 'done' : i === nextStep ? 'next' : ''}>
                <span className="step-mark">{s.done ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
                <span className="step-text">{s.text}</span>
                {i === nextStep && (
                  <button className="primary small" onClick={s.action}>
                    {s.cta} <ArrowRight size={14} />
                  </button>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {top.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>{tr('Most used codes', 'Códigos más usados')}</h2>
            <span className="label-mono">{tr('quotes', 'citas')}</span>
          </div>
          <ul className="bars">
            {top.map(({ c, n }) => (
              <li key={c.id}>
                <button onClick={() => go({ tab: 'codigos', codeId: c.id })}>
                  <span className="bar-label">
                    <span className="dot" style={{ ['--c' as string]: codeColor(c) }} />
                    <span>{c.name}</span>
                  </span>
                  <span className="bar">
                    <span className="bar-fill" style={{ width: `${(n / max) * 100}%`, background: codeColor(c) }} />
                  </span>
                  <span className="bar-n">{n.toLocaleString(locale)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div id="copias-de-seguridad">
        <Backups api={backups} />
      </div>

      {imported && !justImported && importDetails}
    </div>
  )
}

function Progress({ label, n, of, detail }: { label: string; n: number; of: number; detail: string }) {
  const pct = of ? Math.round((n / of) * 100) : 0
  return (
    <div className="progress-item">
      <div className="row">
        <span className="label-mono">{label}</span>
        <span className="big">{pct}%</span>
      </div>
      <div className="meter">
        <div className="meter-fill accent" style={{ width: `${pct}%` }} />
      </div>
      <span className="muted small">{detail}</span>
    </div>
  )
}
