import type { Project } from '../qdpx/model.ts'
import { isOwnExport, shortOrigin } from '../qdpx/origin.ts'
import { locale, tr } from '../i18n.ts'

const VENDOR: Record<string, string> = {
  atlasti: 'ATLAS.ti',
  nvivo: 'NVivo',
  maxqda: 'MAXQDA',
  quirkos: 'Quirkos',
  qualcoder: 'QualCoder',
  otro: tr('another program', 'otro programa'),
}

const COUNT_LABELS: [keyof Project['report']['counts'], string][] = [
  ['documentos', tr('Documents', 'Documentos')],
  ['citas', tr('Quotes', 'Citas')],
  ['codigos', tr('Codes', 'Códigos')],
  ['codificaciones', tr('Codings', 'Codificaciones')],
  ['memos', 'Memos'],
  ['grupos', tr('Groups', 'Grupos')],
  ['vinculos', tr('Links', 'Vínculos')],
  ['redes', tr('Networks', 'Redes')],
  ['variables', 'Variables'],
  ['casos', tr('Cases', 'Casos')],
  ['usuarios', tr('Users', 'Usuarios')],
]

/** `embedded`: inside the project overview, which already shows the name; the header is not repeated there. */
export function Report({ project, onExplore, embedded = false }: { project: Project; onExplore: () => void; embedded?: boolean }) {
  const r = project.report
  const v = r.verification
  const textQuotes = v.checked + v.unverifiable
  const errors = r.warnings.filter((w) => w.level === 'error')
  const avisos = r.warnings.filter((w) => w.level === 'aviso')
  const infos = r.warnings.filter((w) => w.level === 'info')
  const pct = v.checked ? Math.round((v.ok / v.checked) * 100) : 0
  const own = isOwnExport(project.origin)
  const program = own ? tr('this app', 'esta app') : r.vendor !== 'otro' ? VENDOR[r.vendor] : project.origin ? shortOrigin(project.origin) : VENDOR.otro
  const source = (
    <>
      {own ? tr('Copy exported from ', 'Copia exportada desde ') : tr('Exported from ', 'Exportado desde ')}
      <strong>{program}</strong>
      {!own && r.vendor !== 'otro' && project.origin ? ` (${shortOrigin(project.origin)})` : ''}
      {r.kind === 'libro-de-codigos' ? tr(' · codebook', ' · libro de códigos') : ''}
    </>
  )

  return (
    <div className="report">
      {embedded ? (
        <p className="muted small report-source">{source}</p>
      ) : (
        <header className="report-head">
          <p className="eyebrow">{tr('Import report ·', 'Informe de importación ·')} {r.fileName}</p>
          <h1>{project.name}</h1>
          <p className="muted">{source}</p>
        </header>
      )}

      <section className="card">
        <h2>{tr('What was imported', 'Qué se importó')}</h2>
        {!own && (
          <p className="muted small">
            {tr('Compare these numbers with the ones shown by', 'Compara estos números con los que muestra')} {r.vendor !== 'otro' ? VENDOR[r.vendor] : tr('the program it came from', 'el programa de origen')}
            {r.vendor === 'atlasti' ? tr(' in its Project Explorer', ' en su Explorador de proyecto') : ''}.
          </p>
        )}
        <div className="counts">
          {COUNT_LABELS.filter(([k]) => r.counts[k] > 0 || ['documentos', 'citas', 'codigos', 'memos'].includes(k)).map(([k, label]) => (
            <div key={k} className="count">
              <span className="count-n">{r.counts[k].toLocaleString(locale)}</span>
              <span className="count-l">{label}</span>
            </div>
          ))}
        </div>
      </section>

      {textQuotes > 0 && (
        <section className="card">
          <h2>{tr('Did every quote land in its place?', '¿Cada cita quedó en su lugar?')}</h2>
          {v.checked > 0 ? (
            <>
              <div className="meter" aria-label={tr(`${pct}% verified`, `${pct}% verificadas`)}>
                <div className={`meter-fill ${v.mismatched ? 'warn' : ''}`} style={{ width: `${pct}%` }} />
              </div>
              <p>
                <strong>
                  {v.ok.toLocaleString(locale)} {tr('of', 'de')} {v.checked.toLocaleString(locale)}
                </strong>{' '}
                {tr('text quotes match the text stored in the file exactly', 'citas de texto coinciden exactamente con el texto guardado en el archivo')}
                {v.mismatched ? (
                  <>
                    {' '}
                    · <span className="bad">{v.mismatched} {tr('do not match', 'no coinciden')}</span>
                  </>
                ) : (
                  ' ✓'
                )}
              </p>
            </>
          ) : null}
          {v.unverifiable > 0 && (
            <p className="muted small">
              {v.unverifiable.toLocaleString(locale)} {tr('quote(s) do not have their text in the file', 'cita(s) no traen su texto en el archivo')}
              {r.vendor === 'nvivo' ? tr(' (NVivo does not export it)', ' (NVivo no lo exporta)') : ''}{tr(': they were placed by checking that they start and end at word boundaries.', ': se ubicaron revisando que empiecen y terminen en bordes de palabra.')}
            </p>
          )}
        </section>
      )}

      {(errors.length > 0 || avisos.length > 0) && (
        <section className="card">
          <h2>{tr('To check', 'Para revisar')}</h2>
          <ul className="warnings">
            {[...errors, ...avisos].map((w, i) => (
              <li key={i} className={w.level}>
                <span className="tag">{w.level === 'error' ? 'Error' : tr('Warning', 'Aviso')}</span>
                {w.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {infos.length > 0 && (
        <section className="card">
          <h2>{tr('Import details', 'Detalles de la importación')}</h2>
          <ul className="warnings">
            {infos.map((w, i) => (
              <li key={i} className="info">
                {w.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.notCarriedByStandard.length > 0 && (
        <section className="card subtle">
          <h2>{tr('What the QDPX format does not bring from', 'Lo que el formato QDPX no trae desde')} {VENDOR[r.vendor]}</h2>
          <p className="muted small">
            {tr('This is not an import error: the REFI-QDA standard has nowhere to store these things. Keep the original copy of the project as well.', 'No es un error de la importación: el estándar REFI-QDA no tiene dónde guardar estas cosas. Conviene conservar también la copia original del proyecto.')}
          </p>
          <ul className="plain">
            {r.notCarriedByStandard.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="actions">
        <button className="primary" onClick={onExplore}>
          {tr('Explore the project →', 'Explorar el proyecto →')}
        </button>
      </div>
    </div>
  )
}
