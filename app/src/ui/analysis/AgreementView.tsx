// Intercoder agreement: two people coded the same interviews separately; this measures how much they agree,
// code by code (percentage, Cohen's κ and Krippendorff's α per character), and shows the passages where they
// disagree so they can talk them over. The calculations are in analysis/agreement.ts.

import { ArrowLeftRight, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  agreement,
  agreementSheets,
  codersOf,
  coderName,
  coderOf,
  defaultPair,
  disagreements,
  kappaLabel,
  SIN_AUTOR,
  verdict,
  VERDICT_HINT,
  VERDICT_LABEL,
  type AgreementOptions,
  type Counts,
  type Measures,
} from '../../analysis/agreement.ts'
import { codeTree } from '../../analysis/query.ts'
import { reportFileName } from '../../analysis/reports.ts'
import { locale, tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadXlsx } from '../download.ts'
import { CodePicker, type Edit } from '../edit.tsx'
import { codeColor, withContext } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { DocScope } from './DocScope.tsx'
import { MergeCoder } from './MergeCoder.tsx'
import { scopeSources } from './scope.ts'

/** Differences shorter than this many characters are hidden by default: they are usually edges (a space, a period). */
const SMALL = 5

const n = (x: number) => x.toLocaleString(locale)
const f3 = (x: number) => (Number.isFinite(x) ? x.toLocaleString(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : '—')
const pct = (x: number) => (Number.isFinite(x) ? `${(x * 100).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}${tr('%', ' %')}` : '—')

/** Codes used by either of the two, in tree order. */
function usedBy(p: Project, a: string, b: string): string[] {
  const used = new Set(
    Object.values(p.codings)
      .filter((c) => [a, b].includes(coderOf(p, c)))
      .map((c) => c.codeId),
  )
  return codeTree(p)
    .map((x) => x.code.id)
    .filter((id) => used.has(id))
}

export function AgreementView({
  p,
  go,
  edit,
  storeFile,
}: {
  p: Project
  go: Go
  edit: Edit
  storeFile?: (name: string, bytes: Uint8Array) => Promise<string>
}) {
  const coders = useMemo(() => codersOf(p), [p])
  const [pair, setPair] = useState<[string, string] | null>(null)
  // By default, whoever codes on this computer against the other person (see defaultPair).
  const fallback = useMemo(() => defaultPair(p, edit.userId), [p, edit.userId])
  // If someone in the chosen pair was removed (or their arrival was undone), go back to the default pair.
  const [coderA, coderB] = pair && pair.every((id) => coders.some((c) => c.id === id)) ? pair : fallback
  const [scope, setScope] = useState('')
  const [onlyBoth, setOnlyBoth] = useState(true)
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [picking, setPicking] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [hideSmall, setHideSmall] = useState(true)

  const codeIds = useMemo(() => (chosen ?? usedBy(p, coderA, coderB)).filter((id) => p.codes[id]), [chosen, p, coderA, coderB])
  const opts: AgreementOptions = useMemo(
    () => ({ coderA, coderB, codeIds, sourceIds: scopeSources(p, scope), onlyCodedByBoth: onlyBoth }),
    [coderA, coderB, codeIds, p, scope, onlyBoth],
  )
  const ready = coders.length >= 2 && coderA !== coderB
  const r = useMemo(() => (ready ? agreement(p, opts) : undefined), [p, opts, ready])
  const nameA = coderName(p, coderA)
  const nameB = coderName(p, coderB)

  const setCoder = (which: 0 | 1, id: string) => {
    const next: [string, string] = which === 0 ? [id, coderB] : [coderA, id]
    setPair(next)
    setOpen(null)
  }

  return (
    <div className="analysis-pane agreement">
      <MergeCoder
        p={p}
        edit={edit}
        meName={edit.userId ? p.users[edit.userId]?.name : undefined}
        storeFile={storeFile}
        onMerged={() => {
          // Back to the defaults: the pair from defaultPair and all the codes they used.
          setPair(null)
          setChosen(null)
          setOpen(null)
        }}
      />

      {coders.length < 2 ? (
        <div className="empty small-empty">
          <p>
            {tr(
              <>
                Measuring agreement takes two coders.{' '}
                {coders.length === 0
                  ? 'There are no codings yet.'
                  : coders[0].id === SIN_AUTOR
                    ? `So far all the codings belong to this project (with no author name${edit.userId ? '' : '; choose “Who is coding?” in the bar above so that what you code from now on is under your name'}).`
                    : `So far everything was coded by ${coders[0].name}.`}{' '}
                Bring in the other person's work with the button above.
              </>,
              <>
                Para medir el acuerdo hacen falta dos codificadores.{' '}
                {coders.length === 0
                  ? 'Todavía no hay codificaciones.'
                  : coders[0].id === SIN_AUTOR
                    ? `Por ahora todas las codificaciones son de este proyecto (sin nombre de autor${edit.userId ? '' : '; elige «¿Quién codifica?» en la barra de arriba para que lo que sigas codificando quede a tu nombre'}).`
                    : `Por ahora todo lo codificó ${coders[0].name}.`}{' '}
                Trae el trabajo del otro con el botón de arriba.
              </>,
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="filters">
            <div className="filter-row">
              <span className="filter-label">{tr('Compare', 'Comparar')}</span>
              <div className="chips">
                <CoderSelect p={p} value={coderA} onChange={(id) => setCoder(0, id)} side="a" />
                <button className="icon-btn" title={tr('Swap', 'Intercambiar')} aria-label={tr('Swap coders', 'Intercambiar codificadores')} onClick={() => setPair([coderB, coderA])}>
                  <ArrowLeftRight size={14} />
                </button>
                <CoderSelect p={p} value={coderB} onChange={(id) => setCoder(1, id)} side="b" />
              </div>
            </div>
            <div className="filter-row">
              <span className="filter-label">{tr('Documents', 'Documentos')}</span>
              <div className="chips">
                <DocScope p={p} value={scope} onChange={(v) => (setScope(v), setOpen(null))} />
                <label className="toggle small">
                  <input type="checkbox" checked={onlyBoth} onChange={(e) => (setOnlyBoth(e.target.checked), setOpen(null))} />
                  {tr('Only those both coded', 'Solo los que codificaron los dos')}
                </label>
              </div>
            </div>
            <div className="filter-row">
              <span className="filter-label">{tr('Codes', 'Códigos')}</span>
              <div className="chips">
                {codeIds.map((id) => (
                  <span key={id} className="code-chip-wrap">
                    <span className="code-chip static" style={{ ['--c' as string]: codeColor(p.codes[id]) }}>
                      {p.codes[id].name}
                    </span>
                    <button
                      className="chip-x"
                      title={tr('Leave out of the calculation', 'Quitar del cálculo')}
                      onClick={() => {
                        setChosen(codeIds.filter((x) => x !== id))
                        if (open === id) setOpen(null)
                      }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
                {!picking && (
                  <button className="ghost small" onClick={() => setPicking(true)}>
                    <Plus size={13} /> {tr('code', 'código')}
                  </button>
                )}
                {chosen && (
                  <button className="ghost small" onClick={() => setChosen(null)} title={tr('All the codes either of them used', 'Todos los códigos que usó alguno de los dos')}>
                    {tr('All they used', 'Todos los que usaron')}
                  </button>
                )}
              </div>
            </div>
            {picking && (
              <CodePicker
                p={p}
                exclude={codeIds}
                placeholder={tr('Add code…', 'Agregar código…')}
                onPick={(id) => {
                  setChosen([...codeIds, id])
                  setPicking(false)
                }}
                onClose={() => setPicking(false)}
              />
            )}
          </div>

          {!ready || !r ? (
            <div className="empty small-empty">{tr('Choose two different coders.', 'Elige dos codificadores distintos.')}</div>
          ) : (
            <>
              <p className="muted small agree-scope">
                {tr(
                  <>
                    Measured over <strong>{n(r.chars)} characters</strong> in {r.documents === 1 ? '1 document' : `${n(r.documents)} documents`}: each character is
                    either coded or not by each person, no matter how they cut their quotes. Text and transcripts only
                    {r.excluded > 0 && (
                      <>
                        ; <strong>{r.excluded === 1 ? '1 coding' : `${n(r.excluded)} codings`}</strong> in PDF, image, audio or video {r.excluded === 1 ? 'is' : 'are'} not counted
                      </>
                    )}
                    {r.skippedSources > 0 && (
                      <>
                        ; {r.skippedSources === 1 ? '1 document is left out' : `${n(r.skippedSources)} documents are left out`} because the two of them did not both code{' '}
                        {r.skippedSources === 1 ? 'it' : 'them'}
                      </>
                    )}
                    .
                  </>,
                  <>
                    Se mide sobre <strong>{n(r.chars)} caracteres</strong> de {r.documents === 1 ? '1 documento' : `${n(r.documents)} documentos`}: cada carácter
                    está codificado o no por cada persona, sin importar cómo cortó sus citas. Solo texto y transcripciones
                    {r.excluded > 0 && (
                      <>
                        ; <strong>{r.excluded === 1 ? '1 codificación' : `${n(r.excluded)} codificaciones`}</strong> en PDF, imagen, audio o video no entran
                      </>
                    )}
                    {r.skippedSources > 0 && (
                      <>
                        ; {r.skippedSources === 1 ? '1 documento queda fuera' : `${n(r.skippedSources)} documentos quedan fuera`} porque no lo codificaron los dos
                      </>
                    )}
                    .
                  </>,
                )}
              </p>

              <div className="results-head">
                <strong>
                  {tr(
                    <>
                      Agreement between <span className="coder-a">{nameA}</span> and <span className="coder-b">{nameB}</span>
                    </>,
                    <>
                      Acuerdo entre <span className="coder-a">{nameA}</span> y <span className="coder-b">{nameB}</span>
                    </>,
                  )}
                </strong>
                <span className="muted small">{tr('Click a code to see where they disagree.', 'Clic en un código para ver en qué no coinciden.')}</span>
                <span className="spacer" />
                <button className="ghost small" disabled={!codeIds.length} onClick={() => void downloadXlsx(agreementSheets(p, opts, r), reportFileName(p, tr(`Agreement ${nameA} and ${nameB}`, `Acuerdo ${nameA} y ${nameB}`), 'xlsx'))}>
                  Excel
                </button>
              </div>

              {codeIds.length === 0 ? (
                <div className="empty small-empty">{tr('Neither of them applied codes in these documents. Add a code to measure.', 'Ninguno de los dos aplicó códigos en estos documentos. Agrega un código para medir.')}</div>
              ) : (
                <div className="table-wrap">
                  <table className="matrix agree-table">
                    <thead>
                      <tr>
                        <th className="row-head">{tr('Code', 'Código')}</th>
                        <th title={tr(`${nameA}'s quotes with this code`, `Citas de ${nameA} con este código`)}>{tr('Quotes', 'Citas')} {nameA}</th>
                        <th title={tr(`${nameB}'s quotes with this code`, `Citas de ${nameB} con este código`)}>{tr('Quotes', 'Citas')} {nameB}</th>
                        <th title={tr(`Characters coded by ${nameA}`, `Caracteres que codificó ${nameA}`)}>{tr('Chars.', 'Caract.')} {nameA}</th>
                        <th title={tr(`Characters coded by ${nameB}`, `Caracteres que codificó ${nameB}`)}>{tr('Chars.', 'Caract.')} {nameB}</th>
                        <th title={tr('Characters both of them coded', 'Caracteres que codificaron los dos')}>{tr('In common', 'En común')}</th>
                        <th title={tr('Of what either one coded, the part both coded: a ÷ (a + b + c)', 'De lo que alguno codificó, la parte que codificaron los dos: a ÷ (a + b + c)')}>{tr('Overlap', 'Solapamiento')}</th>
                        <th title={tr('Characters where they agree (both coded it or neither did) ÷ all characters', 'Caracteres en que coinciden (los dos lo codificaron o ninguno) ÷ todos los caracteres')}>{tr('Agreement', 'Acuerdo')}</th>
                        <th title={tr("Cohen's κ: agreement corrected for chance", 'κ de Cohen: acuerdo corregido por azar')}>κ</th>
                        <th title={tr("Krippendorff's binary α: agreement corrected for chance, with a correction for small samples", 'α de Krippendorff binario: acuerdo corregido por azar, con corrección para muestras pequeñas')}>α</th>
                        <th>{tr('Interpretation', 'Interpretación')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.rows.map((row) => (
                        <Row
                          key={row.codeId}
                          name={p.codes[row.codeId]?.name ?? '—'}
                          color={codeColor(p.codes[row.codeId])}
                          x={row}
                          on={open === row.codeId}
                          onClick={() => setOpen(open === row.codeId ? null : row.codeId)}
                        />
                      ))}
                    </tbody>
                    {r.rows.length > 1 && (
                      <tfoot>
                        <Row name="Total" x={r.total} title={tr('The tables of all the codes are added up and the measures are calculated on the sum', 'Se suman las tablas de todos los códigos y se calcula sobre la suma')} />
                      </tfoot>
                    )}
                  </table>
                </div>
              )}

              <div className="agree-legend small">
                {(['confiable', 'tentativo', 'insuficiente'] as const).map((v) => (
                  <span key={v}>
                    <span className={`verdict ${v}`}>{VERDICT_LABEL[v]}</span> <span className="muted">{VERDICT_HINT[v]}</span>
                  </span>
                ))}
              </div>
              <details className="agree-method small">
                <summary>{tr('How is it calculated?', '¿Cómo se calcula?')}</summary>
                <p>
                  {tr(
                    <>
                      For each code, every character in the documents falls into one of four cells: coded by both (<em>a</em>), only by {nameA} (<em>b</em>), only by{' '}
                      {nameB} (<em>c</em>) or by neither (<em>d</em>); <em>N</em> = a + b + c + d.
                    </>,
                    <>
                      Para cada código, cada carácter de los documentos queda en una de cuatro casillas: lo codificaron los dos (<em>a</em>), solo {nameA} (
                      <em>b</em>), solo {nameB} (<em>c</em>) o ninguno (<em>d</em>); <em>N</em> = a + b + c + d.
                    </>,
                  )}
                </p>
                <ul>
                  <li>
                    {tr(
                      <>
                        <strong>Agreement</strong> = (a + d) ÷ N. It is always high if the code is rare (almost everything is “neither”): that is why it is corrected for
                        chance.
                      </>,
                      <>
                        <strong>Acuerdo</strong> = (a + d) ÷ N. Siempre es alto si el código es raro (casi todo es «ninguno»): por eso se corrige por azar.
                      </>,
                    )}
                  </li>
                  <li>
                    {tr(
                      <>
                        <strong>Overlap</strong> = a ÷ (a + b + c): of what either one coded, how much both marked.
                      </>,
                      <>
                        <strong>Solapamiento</strong> = a ÷ (a + b + c): de lo que alguno codificó, cuánto marcaron los dos.
                      </>,
                    )}
                  </li>
                  <li>
                    {tr(
                      <>
                        <strong>Cohen's κ</strong> = (pₒ − pₑ) ÷ (1 − pₑ), with pₒ = (a + d) ÷ N and pₑ = [(a + b)(a + c) + (c + d)(b + d)] ÷ N². Landis and Koch's
                        reference: up to 0.20 slight, 0.40 fair, 0.60 moderate, 0.80 substantial, above that almost perfect.
                      </>,
                      <>
                        <strong>κ de Cohen</strong> = (pₒ − pₑ) ÷ (1 − pₑ), con pₒ = (a + d) ÷ N y pₑ = [(a + b)(a + c) + (c + d)(b + d)] ÷ N². Referencia de
                        Landis y Koch: hasta 0,20 leve, 0,40 regular, 0,60 moderado, 0,80 sustancial, más es casi perfecto.
                      </>,
                    )}
                  </li>
                  <li>
                    {tr(
                      <>
                        <strong>Krippendorff's binary α</strong> (nominal, two coders, each character is one unit) = 1 − (n − 1)(b + c) ÷ (n₀ · n₁), with n = 2N, n₁ = 2a +
                        b + c and n₀ = 2d + b + c. Krippendorff's thresholds: 0.800 or more is reliable; between 0.667 and 0.800 only allows tentative conclusions;
                        below that, it is not reliable.
                      </>,
                      <>
                        <strong>α de Krippendorff binario</strong> (nominal, dos codificadores, cada carácter una unidad) = 1 − (n − 1)(b + c) ÷ (n₀ · n₁), con
                        n = 2N, n₁ = 2a + b + c y n₀ = 2d + b + c. Umbrales de Krippendorff: 0,800 o más es confiable; entre 0,667 y 0,800 permite solo
                        conclusiones provisionales; menos, no es confiable.
                      </>,
                    )}
                  </li>
                  <li>
                    {tr(
                      <>
                        <strong>Total</strong>: the four cells of all the codes are added up and the same measures are calculated.
                      </>,
                      <>
                        <strong>Total</strong>: se suman las cuatro casillas de todos los códigos y se calculan las mismas medidas.
                      </>,
                    )}
                  </li>
                  <li>
                    {tr(
                      <>
                        Quotes in PDFs, images, audio and video are not counted yet. Coding a whole document covers all its text. The cu-α per domain is not calculated yet
                        either (it requires groups of mutually exclusive codes).
                      </>,
                      <>
                        Las citas en PDF, imágenes, audio y video todavía no entran. Una codificación del documento completo cubre todo su texto. Tampoco se
                        calcula aún el cu-α por dominio (exige grupos de códigos mutuamente excluyentes).
                      </>,
                    )}
                  </li>
                </ul>
              </details>

              {open && p.codes[open] && <Drill p={p} go={go} opts={opts} codeId={open} hideSmall={hideSmall} setHideSmall={setHideSmall} onClose={() => setOpen(null)} />}
            </>
          )}
        </>
      )}
    </div>
  )
}

function CoderSelect({ p, value, onChange, side }: { p: Project; value: string; onChange: (id: string) => void; side: 'a' | 'b' }) {
  return (
    <select className={`coder-select coder-${side}`} value={value} onChange={(e) => onChange(e.target.value)} aria-label={side === 'a' ? tr('First coder', 'Primer codificador') : tr('Second coder', 'Segundo codificador')}>
      {codersOf(p).map((c) => (
        <option key={c.id} value={c.id}>
          {c.name} ({c.codings.toLocaleString(locale)})
        </option>
      ))}
    </select>
  )
}

function Row({
  name,
  color,
  x,
  on,
  onClick,
  title,
}: {
  name: string
  color?: string
  x: Measures & { counts: Counts; quotesA: number; quotesB: number }
  on?: boolean
  onClick?: () => void
  title?: string
}) {
  const v = verdict(x.alpha)
  return (
    <tr className={`${onClick ? 'clickable' : ''}${on ? ' on' : ''}`} onClick={onClick} title={title}>
      <th className="row-head">
        {color && <span className="dot" style={{ ['--c' as string]: color }} />} {name}
      </th>
      <td>{n(x.quotesA)}</td>
      <td>{n(x.quotesB)}</td>
      <td>{n(x.counts.both + x.counts.onlyA)}</td>
      <td>{n(x.counts.both + x.counts.onlyB)}</td>
      <td>{n(x.counts.both)}</td>
      <td>{pct(x.overlap)}</td>
      <td>{pct(x.percent)}</td>
      <td title={`κ ${kappaLabel(x.kappa)}`}>{f3(x.kappa)}</td>
      <td className="strong">{f3(x.alpha)}</td>
      <td>
        <span className={`verdict ${v}`} title={VERDICT_HINT[v]}>
          {VERDICT_LABEL[v]}
        </span>
      </td>
    </tr>
  )
}

/** The disagreements on a code: passages that one person coded and the other did not. */
function Drill({
  p,
  go,
  opts,
  codeId,
  hideSmall,
  setHideSmall,
  onClose,
}: {
  p: Project
  go: Go
  opts: AgreementOptions
  codeId: string
  hideSmall: boolean
  setHideSmall: (v: boolean) => void
  onClose: () => void
}) {
  const all = useMemo(() => disagreements(p, opts, codeId), [p, opts, codeId])
  const shown = hideSmall ? all.filter((d) => d.chars >= SMALL) : all
  const hidden = all.length - shown.length
  const nameA = coderName(p, opts.coderA)
  const nameB = coderName(p, opts.coderB)
  const code = p.codes[codeId]
  const onlyA = shown.filter((d) => d.who === 'A').length
  return (
    <section className="drill agree-drill">
      <div className="results-head">
        <strong>
          <span className="dot" style={{ ['--c' as string]: codeColor(code) }} />{tr(<> {code.name}: where they disagree</>, <> {code.name}: en qué no coinciden</>)}
        </strong>
        <span className="muted small">
          {tr(
            <>
              {shown.length === 1 ? '1 passage' : `${n(shown.length)} passages`} · {n(onlyA)} only by {nameA} · {n(shown.length - onlyA)} only by {nameB}
            </>,
            <>
              {shown.length === 1 ? '1 fragmento' : `${n(shown.length)} fragmentos`} · {n(onlyA)} solo de {nameA} · {n(shown.length - onlyA)} solo de {nameB}
            </>,
          )}
        </span>
        <span className="spacer" />
        <label className="toggle small" title={tr('Differences of a space, a comma or a short word at the edge of the quote', 'Diferencias de un espacio, una coma o una palabra corta en el borde de la cita')}>
          <input type="checkbox" checked={hideSmall} onChange={(e) => setHideSmall(e.target.checked)} />
          {tr(
            <>
              Hide differences under {SMALL} characters{hideSmall && hidden > 0 ? ` (${n(hidden)})` : ''}
            </>,
            <>
              Ocultar diferencias de menos de {SMALL} caracteres{hideSmall && hidden > 0 ? ` (${n(hidden)})` : ''}
            </>,
          )}
        </label>
        <button className="ghost small" onClick={onClose}>
          {tr('Close', 'Cerrar')}
        </button>
      </div>
      {code.description && (
        <p className="agree-def small">
          <span className="muted">{tr('Definition:', 'Definición:')}</span> {code.description}
        </p>
      )}
      {shown.length === 0 && <p className="muted small">{all.length ? tr('There are only edge differences.', 'Solo hay diferencias de borde.') : tr('They agree on everything: there are no disagreements on this code.', 'Coinciden en todo: no hay desacuerdos con este código.')}</p>}
      {shown.map((d, i) => {
        const src = p.sources[d.sourceId]
        const text = (d.transcriptId ? src.transcripts.find((t) => t.id === d.transcriptId)?.text : src.text) ?? ''
        const ctx = withContext(text, d.start, d.end, 120)
        const head = i === 0 || shown[i - 1].sourceId !== d.sourceId
        const who = d.who === 'A' ? nameA : nameB
        const other = d.who === 'A' ? nameB : nameA
        return (
          <div key={`${d.sourceId}-${d.start}-${d.who}-${i}`}>
            {head && <p className="result-source">{src.name}</p>}
            <article
              className={`ctx-quote agree-item who-${d.who.toLowerCase()}`}
              onClick={() => go({ tab: 'documentos', sourceId: d.sourceId, selectionId: d.quoteId })}
              title={tr(`Open ${who}'s quote in the document`, `Abrir la cita de ${who} en el documento`)}
            >
              <p className="agree-who small">
                <span className={`coder-tag coder-${d.who.toLowerCase()}`}>{tr(<>Only {who}</>, <>Solo {who}</>)}</span>
                <span className="muted">
                  {tr(
                    <>
                      {' '}
                      {other} did not code it · {n(d.chars)} characters
                    </>,
                    <>
                      {' '}
                      {other} no lo codificó · {n(d.chars)} caracteres
                    </>,
                  )}
                </span>
                {d.otherCodeIds.length > 0 && (
                  <span className="agree-alt">
                    <span className="muted">{tr(<>{other} coded it with</>, <>{other} lo codificó con</>)}</span>
                    {d.otherCodeIds.map((id) => (
                      <span key={id} className="code-chip static" style={{ ['--c' as string]: codeColor(p.codes[id]) }}>
                        {p.codes[id]?.name}
                      </span>
                    ))}
                  </span>
                )}
              </p>
              <p className="ctx">
                <span className="muted">{ctx.before}</span>
                <mark>{ctx.quote}</mark>
                <span className="muted">{ctx.after}</span>
              </p>
            </article>
          </div>
        )
      })}
    </section>
  )
}
