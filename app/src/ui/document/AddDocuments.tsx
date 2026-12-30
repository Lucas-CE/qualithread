import { useEffect, useRef, useState } from 'react'
import { tr } from '../../i18n.ts'
import { ACCEPTED_ALL, DocumentError, mediaKind, readDocumentFile } from '../../qdpx/documents.ts'
import type { Project, Source } from '../../qdpx/model.ts'
import { cmdAddSources, makeTextSource } from '../../store/commands.ts'
import { makeMediaSource } from '../../store/media.ts'
import { pdfText } from './pdfText.ts'
import type { Edit } from '../edit.tsx'
import type { Go } from '../nav.ts'
import { plural } from '../helpers.ts'

interface Result {
  fileName: string
  sourceId?: string
  error?: string
  note?: string
}

/** Note on a new audio or video; it does not count as a problem (see commit). */
const OPEN_NOTE = tr('Open it to load or make its transcript.', 'Ábrelo para cargar o hacer su transcripción.')

/** Add new documents: interviews (.docx, .odt, .txt, .md or pasted text), PDFs, images, audio and video. */
export function AddDocuments({
  p,
  edit,
  go,
  storeFile,
  takeFiles,
}: {
  p: Project
  edit: Edit
  go: Go
  storeFile: (name: string, bytes: Uint8Array) => Promise<string>
  /** files that arrived before this screen was open (dropped on the home screen); only given once */
  takeFiles?: () => File[]
}) {
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [dragging, setDragging] = useState(false)
  const [pasteName, setPasteName] = useState('')
  const [pasteText, setPasteText] = useState('')

  /** Adds the documents that were read in a single step (a single "undo"). */
  const commit = (sources: Source[], out: Result[]) => {
    edit.run(cmdAddSources(sources))
    const failed = out.some((r) => r.error || (r.note && r.note !== OPEN_NOTE))
    if (!failed && sources.length) go({ tab: 'documentos', sourceId: sources[0].id })
    else setResults(out)
  }

  const addFiles = async (files: File[]) => {
    if (!files.length) return
    setBusy(true)
    setResults([])
    const sources: Source[] = []
    const out: Result[] = []
    const existing = new Set(Object.values(p.sources).map((s) => s.name.toLowerCase()))
    for (const file of files) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const media = mediaKind(file.name)
        if (media) {
          const name = file.name.replace(/\.[^.]+$/, '').trim() || file.name
          let text: string | undefined
          let note: string | undefined
          if (media.kind === 'pdf') {
            try {
              text = (await pdfText(bytes)).text || undefined
              if (!text) note = tr('The PDF has no text (is it scanned?): code it by drawing regions.', 'El PDF no tiene texto (¿escaneado?): se codifica dibujando regiones.')
            } catch (e) {
              throw new DocumentError(tr(`The PDF could not be read: ${(e as Error).message}`, `No se pudo leer el PDF: ${(e as Error).message}`))
            }
          }
          const s = makeMediaSource({ userId: edit.userId }, media.kind, name, { declaredPath: file.name, scheme: 'internal', status: 'ok' }, text)
          // The file is stored on this computer under the document's id (it is included in the export).
          s.mediaFile!.zipEntry = await storeFile(`${s.id}.${media.ext}`, bytes)
          sources.push(s)
          if (media.kind === 'audio' || media.kind === 'video') note = OPEN_NOTE
          out.push({ fileName: file.name, sourceId: s.id, note })
          continue
        }
        const doc = await readDocumentFile(file.name, bytes)
        const s = makeTextSource({ userId: edit.userId }, doc.name, doc.text)
        if (doc.richExt) {
          // The formatted original is kept: it goes into the export as richTextPath.
          const entry = await storeFile(`${s.id}.${doc.richExt}`, bytes)
          s.richFile = { declaredPath: file.name, scheme: 'internal', zipEntry: entry, status: 'ok' }
        }
        sources.push(s)
        const dup = existing.has(s.name.toLowerCase())
        existing.add(s.name.toLowerCase())
        out.push({ fileName: file.name, sourceId: s.id, note: dup ? tr(`There was already a document called “${s.name}”; this one was added anyway.`, `Ya había un documento llamado «${s.name}»; se agregó igual.`) : undefined })
      } catch (e) {
        out.push({ fileName: file.name, error: e instanceof DocumentError ? e.message : tr(`Could not be read: ${(e as Error).message}`, `No se pudo leer: ${(e as Error).message}`) })
      }
    }
    commit(sources, out)
    setBusy(false)
  }

  const add = useRef(addFiles)
  useEffect(() => {
    add.current = addFiles
  })
  useEffect(() => {
    const files = takeFiles?.() ?? []
    if (files.length) void add.current(files)
  }, [takeFiles])

  const addPasted = () => {
    const text = pasteText.replace(/\r\n?/g, '\n')
    if (!text.trim()) return
    const name = pasteName.trim() || tr(`Interview ${p.sourceOrder.length + 1}`, `Entrevista ${p.sourceOrder.length + 1}`)
    const s = makeTextSource({ userId: edit.userId }, name, text)
    setPasteName('')
    setPasteText('')
    commit([s], [{ fileName: name, sourceId: s.id }])
  }

  const added = results.filter((r) => r.sourceId)

  return (
    <div className="memoview add-docs">
      <header className="doc-head">
        <span className="kind">{tr('Documents', 'Documentos')}</span>
        <h2>{tr('Add documents', 'Agregar documentos')}</h2>
        <p className="muted">
          {tr('Text interviews, PDFs, images, audio or video. They are stored on this computer (nothing is uploaded) and included in the .qdpx export.', 'Entrevistas en texto, PDF, imágenes, audio o video. Se guardan en este computador (nada se sube a internet) y salen en la exportación .qdpx.')}
        </p>
      </header>

      <label
        className={`dropzone${dragging ? ' on' : ''}${busy ? ' busy' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (!busy) void addFiles([...e.dataTransfer.files])
        }}
      >
        <strong>{busy ? tr('Reading…', 'Leyendo…') : tr('Drag the files here or click to choose them', 'Arrastra aquí los archivos o haz clic para elegirlos')}</strong>
        <span className="muted small">
          {tr('Word (.docx), LibreOffice (.odt), text (.txt, .md), PDF, images (.jpg, .png…), audio (.mp3, .m4a, .wav…) or video (.mp4, .mov…). You can choose several at once.', 'Word (.docx), LibreOffice (.odt), texto (.txt, .md), PDF, imágenes (.jpg, .png…), audio (.mp3, .m4a, .wav…) o video (.mp4, .mov…). Puedes elegir varios a la vez.')}
        </span>
        <input
          type="file"
          multiple
          accept={ACCEPTED_ALL}
          disabled={busy}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            void addFiles(files)
          }}
        />
      </label>

      {results.length > 0 && (
        <section className="add-results">
          {added.length > 0 && <p className="small">{tr(`${plural(added.length, 'document')} added.`, `${added.length === 1 ? 'Se agregó' : 'Se agregaron'} ${plural(added.length, 'documento')}.`)}</p>}
          <ul>
            {results.map((r, i) => (
              <li key={i} className={r.error ? 'bad-line' : ''}>
                <span className="file">{r.fileName}</span>
                {r.error ? (
                  <span className="small">{r.error}</span>
                ) : (
                  <>
                    {r.note && <span className="muted small">{r.note}</span>}
                    <button className="ghost small" onClick={() => go({ tab: 'documentos', sourceId: r.sourceId })}>
                      {tr('Open', 'Abrir')}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="paste">
        <summary>{tr('Or paste the text of the interview', 'O pega el texto de la entrevista')}</summary>
        <input className="inline-input" placeholder={tr(`Name (for example, Interview ${p.sourceOrder.length + 1})`, `Nombre (por ejemplo, Entrevista ${p.sourceOrder.length + 1})`)} value={pasteName} onChange={(e) => setPasteName(e.target.value)} />
        <textarea className="memo-edit" rows={10} placeholder={tr('Paste the transcript here…', 'Pega aquí la transcripción…')} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
        <div className="head-actions">
          <button className="primary small" disabled={!pasteText.trim()} onClick={addPasted}>
            {tr('Add document', 'Agregar documento')}
          </button>
        </div>
      </details>
    </div>
  )
}
