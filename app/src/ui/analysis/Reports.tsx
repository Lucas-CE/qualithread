// Reports ready to download in Word or Excel, with the same numbers shown on screen.

import { plainNotes } from '../../store/study.ts'
import { useState } from 'react'
import { codeTable, codeTree, filterQuotes } from '../../analysis/query.ts'
import { codebookDoc, codebookSheet, codeTableSheet, memosDoc, quotesByCodeDoc, quotesSheet, reportFileName, showAuthors } from '../../analysis/reports.ts'
import { tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadDocx, downloadXlsx } from '../download.ts'
import { plural } from '../helpers.ts'
import { historyDoc, historySheet } from '../../analysis/history.ts'
import type { HistoryLoader } from './HistoryView.tsx'

interface Item {
  title: string
  text: string
  word?: () => Promise<void>
  excel?: () => Promise<void>
  disabled?: string
}

export function Reports({ p, history }: { p: Project; history: HistoryLoader }) {
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const quotes = filterQuotes(p, {})
  const nCodes = Object.keys(p.codes).length
  const nMemos = plainNotes(p).length
  const run = (key: string, f: () => Promise<void>) => async () => {
    setBusy(key)
    setError(undefined)
    try {
      await f()
    } catch (e) {
      console.error(e)
      setError(tr(`The report could not be created: ${(e as Error).message}`, `No se pudo generar el informe: ${(e as Error).message}`))
    } finally {
      setBusy(undefined)
    }
  }

  const items: Item[] = [
    {
      title: tr('Codebook', 'Libro de códigos'),
      text: tr(`${plural(nCodes, 'code')} with hierarchy, definition, and number of quotes and documents.`, `Los ${plural(nCodes, 'código')} con su jerarquía, definición, número de citas y documentos.`),
      word: () => downloadDocx(codebookDoc(p), reportFileName(p, tr('Codebook', 'Libro de códigos'), 'docx')),
      excel: () => downloadXlsx([codebookSheet(p)], reportFileName(p, tr('Codebook', 'Libro de códigos'), 'xlsx')),
      disabled: nCodes ? undefined : tr('There are no codes yet.', 'Todavía no hay códigos.'),
    },
    {
      title: tr('Quotes by code', 'Citas por código'),
      text: tr(`Each code with its definition and all its quotes, with the document they come from${showAuthors(p) ? ' and who made them' : ''}. A quote with two codes appears under both.`, `Cada código con su definición y todas sus citas, con el documento de donde vienen${showAuthors(p) ? ' y quién la hizo' : ''}. Una cita con dos códigos aparece en ambos.`),
      word: () =>
        downloadDocx(
          quotesByCodeDoc(
            p,
            codeTree(p).map((x) => x.code.id),
            quotes,
          ),
          reportFileName(p, tr('Quotes by code', 'Citas por código'), 'docx'),
        ),
      disabled: Object.keys(p.codings).length ? undefined : tr('There are no coded quotes yet.', 'Todavía no hay citas codificadas.'),
    },
    {
      title: tr('All quotes', 'Todas las citas'),
      text: tr(`${plural(quotes.length, 'quote')} in a spreadsheet: document, location, text, codes, comment${Object.keys(p.users).length ? ', who made it, who coded it' : ''} and document variables.`, `Las ${plural(quotes.length, 'cita')} en una planilla: documento, ubicación, texto, códigos, comentario${Object.keys(p.users).length ? ', quién la hizo y quién la codificó' : ''} y variables del documento.`),
      excel: () => downloadXlsx([quotesSheet(p, quotes)], reportFileName(p, tr('Quotes', 'Citas'), 'xlsx')),
      disabled: quotes.length ? undefined : tr('There are no quotes yet.', 'Todavía no hay citas.'),
    },
    {
      title: tr('Full analysis (Excel)', 'Análisis completo (Excel)'),
      text: tr('A workbook with several sheets: codebook, quotes and the table of codes by document.', 'Un libro con varias hojas: libro de códigos, citas y la tabla de códigos por documento.'),
      excel: () =>
        downloadXlsx(
          [codebookSheet(p), quotesSheet(p, quotes), codeTableSheet(codeTable(p, { by: 'documento' }, { includeChildren: true }), tr('Codes by document', 'Códigos por documento'))],
          reportFileName(p, tr('Analysis', 'Análisis'), 'xlsx'),
        ),
      disabled: nCodes && quotes.length ? undefined : tr('You need codes and quotes first.', 'Hace falta tener códigos y citas.'),
    },
    {
      title: 'Memos',
      text: tr(`${plural(nMemos, 'memo')} from the project, with the date${showAuthors(p) ? ', who wrote it' : ''} and what it is linked to.`, `Los ${plural(nMemos, 'memo')} del proyecto, con fecha${showAuthors(p) ? ', quién lo escribió' : ''} y a qué están enlazados.`),
      word: () => downloadDocx(memosDoc(p), reportFileName(p, 'Memos', 'docx')),
      disabled: nMemos ? undefined : tr('There are no memos yet.', 'Todavía no hay memos.'),
    },
    {
      title: tr('Analysis log', 'Bitácora del análisis'),
      text: tr('Every change with date and time: codes created, renamed, merged or redefined, coding and relations. For the methods appendix.', 'Cada cambio con fecha y hora: códigos creados, renombrados, fusionados o redefinidos, codificación y relaciones. Para el anexo metodológico.'),
      word: async () => downloadDocx(historyDoc(p.name, await history()), reportFileName(p, tr('Analysis log', 'Bitácora del análisis'), 'docx')),
      excel: async () => downloadXlsx([historySheet(await history())], reportFileName(p, tr('Analysis log', 'Bitácora del análisis'), 'xlsx')),
    },
  ]

  return (
    <div className="analysis-pane">
      <p className="muted small">
        {tr('For a filtered report (by code, document, group or variable), filter in Find quotes or in the table and download from there.', 'Para un informe filtrado (por código, documento, grupo o variable), filtra en Buscar citas o en la tabla y descarga desde ahí.')}
      </p>
      {error && <p className="error-box">{error}</p>}
      <div className="report-grid">
        {items.map((it) => (
          <article key={it.title} className="card report-item">
            <h3>{it.title}</h3>
            <p className="muted small">{it.disabled ?? it.text}</p>
            <div className="report-actions">
              {it.word && (
                <button className="primary small" disabled={!!it.disabled || !!busy} onClick={run(`${it.title}-w`, it.word)}>
                  {busy === `${it.title}-w` ? tr('Creating…', 'Generando…') : 'Word (.docx)'}
                </button>
              )}
              {it.excel && (
                <button className={`${it.word ? 'ghost' : 'primary'} small`} disabled={!!it.disabled || !!busy} onClick={run(`${it.title}-x`, it.excel)}>
                  {busy === `${it.title}-x` ? tr('Creating…', 'Generando…') : 'Excel (.xlsx)'}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
