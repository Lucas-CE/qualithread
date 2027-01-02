// Read: a document with its phrases marked, and on the right the phrase chosen or the one being marked.

import { Info, MessagesSquare, PencilLine, TextCursorInput, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import { tr } from '../../i18n.ts'
import type { Anchor, Archive, Project, Selection, Source } from '../../qdpx/model.ts'
import { paragraphSegments } from '../../qdpx/textEdit.ts'
import { editableSegments, spanAt, textBetween, timeAt } from '../../qdpx/transcripts.ts'
import { cmdCreateQuotation, cmdCreateTextQuotation, cmdDeleteSource, cmdUpdateQuotation, cmdUpdateRegion, cmdUpdateSource, combine, pdfQuoteName, quotationName } from '../../store/commands.ts'
import { cmdEditSourceText } from '../../store/correct.ts'
import { avQuoteName, avSpanLabel, cmdDeleteTranscript, cmdEditTranscript, cmdRenameTranscript, cmdUpdateAvSpan } from '../../store/media.ts'
import { applyOps } from '../../store/ops.ts'
import { cmdCreateFinding, cmdSetDocRole, cmdSetStance, docLabel, isInterview, isQuestionLine } from '../../store/study.ts'
import { ConfirmDelete, DraftInput, type Edit } from '../edit.tsx'
import './document.css'
import { codeColor, codesOf, groupSelections, selectionColor } from '../helpers.ts'
import { MemoChips } from '../MemoChips.tsx'
import type { Go } from '../nav.ts'
import { HighlightedText, type Range, type TextPick } from './HighlightedText.tsx'
import { PdfWithRegions, type RegionDraft } from './PdfView.tsx'
import { PictureWithRegions } from './PictureView.tsx'
import { NewPhrase, type Marking } from '../phrase/NewPhrase.tsx'
import { PhrasePanel } from '../phrase/PhrasePanel.tsx'
import { labelsIn } from '../phrase/pickers.tsx'
import { Frame, Material } from '../study/parts.tsx'
import { useObjectUrl } from './useObjectUrl.ts'
import { AvTimeline, type TimelineBar } from './AvTimeline.tsx'
import { isComplete, markPending, reachedEnd, type PendingSpan, type Span } from './avTimeline.ts'
import { DocumentDetails } from './DocumentDetails.tsx'
import { TranscriptLoader } from './TranscriptLoader.tsx'
import { SegmentEditor } from './SegmentEditor.tsx'
import { MoreMenu } from './MoreMenu.tsx'
import { formatMs } from '../helpers.ts'
import { quoteText } from '../../analysis/query.ts'
import { documentNumber, paragraphAt, quoteNumber, quoteWhere } from './quoteId.ts'

/** Text selection in the document or in one of its transcripts. */
type Pick = TextPick & { transcriptId?: string }

export function DocumentView({
  project: p,
  archive,
  source,
  activeSelectionId,
  reveal,
  go,
  edit,
}: {
  project: Project
  archive: Archive
  source: Source
  activeSelectionId?: string
  /** passage of the text to show and leave selected */
  reveal?: { start: number; end: number; transcriptId?: string }
  go: Go
  edit: Edit
}) {
  const sels = useMemo(() => source.selectionIds.map((id) => p.selections[id]).filter(Boolean), [p, source])
  const groups = useMemo(() => groupSelections(sels), [sels])
  const mediaUrl = useObjectUrl(archive, source.mediaFile)
  const mediaRef = useRef<HTMLMediaElement>(null)
  const closeQuote = () => go({ tab: 'documentos', sourceId: source.id })
  const pick = (id: string) => {
    dropPick()
    go({ tab: 'documentos', sourceId: source.id, selectionId: id })
  }
  const [textPick, setTextPickState] = useState<Pick | null>(null)
  const [nowMs, setNowMs] = useState<number | null>(null)
  /** transcript being corrected (ids are unique in the project) */
  const [fixing, setFixing] = useState<string | null>(null)
  const [regionPick, setRegionPick] = useState<RegionDraft | null>(null)
  // Audio or video segment being marked (remembered with its document: it does not carry over when switching
  // documents); `marking`: the panel to say what it is about is open.
  const [avDraft, setAvDraft] = useState<{ sourceId: string; span: PendingSpan; marking: boolean } | null>(null)
  const avPending = avDraft?.sourceId === source.id ? avDraft.span : null
  const avMarking = avDraft?.sourceId === source.id && avDraft.marking && isComplete(avPending)
  const setAvMarking = (marking: boolean) => setAvDraft((d) => (d ? { ...d, marking } : d))
  const [media, setMedia] = useState<{ url: string; durationMs: number } | null>(null)
  const durationMs = media && media.url === mediaUrl ? media.durationMs : null
  const trackRef = useRef<HTMLDivElement>(null)
  // A text selection, a drawn region and a segment do not coexist: choosing one discards the others.
  const setTextPick = (t: Pick | null) => {
    setTextPickState(t)
    if (t) {
      setRegionPick(null)
      setAvMarking(false)
      if (activeSelectionId) closeQuote()
    }
  }
  const editRegion = (id: string, anchor: Extract<Anchor, { kind: 'pdf' | 'picture' }>, name?: string) => {
    const cmd = cmdUpdateRegion(p, id, anchor, name)
    if (cmd) edit.run(cmd)
  }
  const drawRegion = (d: RegionDraft) => {
    window.getSelection()?.removeAllRanges()
    setTextPickState(null)
    setRegionPick(d)
  }

  const activeGroup = activeSelectionId ? groups.find((g) => g.some((s) => s.id === activeSelectionId)) : undefined
  // “Quote 3:12”: fixed numbers of the document and of the quote (what is used to cite it in a memo or a report).
  const docNum = documentNumber(p, source.id)
  const numOf = (g: Selection[]) => {
    const quote = quoteNumber(p, g)
    return quote && docNum ? { doc: docNum, quote } : undefined
  }
  const [askDelete, setAskDelete] = useState<string | null>(null)
  const deleting = askDelete === source.id
  const quoteCount = sels.filter((q) => q.anchor.kind !== 'whole').length
  const toRange = (s: Selection): Range => ({
    id: s.id,
    start: (s.anchor as { start: number }).start,
    end: (s.anchor as { end: number }).end,
    color: selectionColor(p, s),
  })
  const textRanges = useMemo<Range[]>(() => sels.filter((s) => s.anchor.kind === 'text').map(toRange), [p, sels]) // eslint-disable-line react-hooks/exhaustive-deps

  // Play only the quote: when selected it plays from its start and stops at its end. Pausing, jumping to another time
  // or “Keep playing” cancel that: pressing play again keeps going. The quote is stored (not its times) so that, if it
  // is adjusted while playing, it stops at the new end.
  const [playingId, setPlayingId] = useState<{ sourceId: string; id: string } | null>(null)
  const playing = useMemo<Span | null>(() => {
    if (playingId?.sourceId !== source.id) return null
    const a = p.selections[playingId.id]?.anchor
    if (!a || (a.kind !== 'av' && a.kind !== 'transcript')) return null
    return a.beginMs !== undefined && a.endMs !== undefined && a.endMs > a.beginMs ? { beginMs: a.beginMs, endMs: a.endMs } : null
  }, [playingId, source.id, p])
  const playingRef = useRef<Span | null>(null)
  useEffect(() => {
    playingRef.current = playing
  }, [playing])
  const stopPlaying = () => {
    playingRef.current = null
    setPlayingId(null)
  }
  const playSel = (s: Selection) => {
    const a = s.anchor
    const el = mediaRef.current
    if (!el) return
    const from = a.kind === 'av' ? a.beginMs : a.kind === 'transcript' ? a.beginMs : undefined
    if (from === undefined) return
    const to = a.kind === 'av' || a.kind === 'transcript' ? a.endMs : undefined
    const span = to !== undefined && to > from ? { beginMs: from, endMs: to } : null
    playingRef.current = span // before jumping: the jump to the start must not cancel it
    setPlayingId(span ? { sourceId: source.id, id: s.id } : null)
    el.currentTime = from / 1000
    void el.play()
  }
  // timeupdate arrives every ~250 ms: to cut right at the end, the clock is checked on every frame while playing.
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      const el = mediaRef.current
      if (el && !el.paused && reachedEnd(el.currentTime * 1000, playingRef.current?.endMs ?? null)) {
        stopPlaying()
        el.pause()
        setNowMs(el.currentTime * 1000)
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])
  /** If someone jumps (with the player controls) outside the quote that is playing, it no longer stops at its end. */
  const onSeeking = (e: SyntheticEvent<HTMLMediaElement>) => {
    const r = playingRef.current
    const ms = e.currentTarget.currentTime * 1000
    if (r && (ms < r.beginMs - 50 || ms > r.endMs)) stopPlaying()
  }

  const pickedTranscript = textPick?.transcriptId ? source.transcripts.find((t) => t.id === textPick.transcriptId) : undefined
  /** What is being marked now, if anything: its anchor, its name and its text. */
  const marking = ((): { anchor: Anchor; name: string; text: string; where: string } | null => {
    if (textPick && pickedTranscript) {
      const { start, end } = textPick
      const text = (pickedTranscript.text ?? '').slice(start, end)
      const beginMs = timeAt(pickedTranscript, start)
      return { anchor: { kind: 'transcript', transcriptId: pickedTranscript.id, start, end, beginMs, endMs: timeAt(pickedTranscript, end) }, name: quotationName(text), text, where: beginMs === undefined ? tr('transcript', 'transcripción') : formatMs(beginMs) }
    }
    if (textPick && source.text !== undefined) {
      const text = source.text.slice(textPick.start, textPick.end)
      const n = paragraphAt(source.text, textPick.start)
      return { anchor: { kind: 'text', start: textPick.start, end: textPick.end }, name: quotationName(text), text, where: tr(`paragraph ${n}`, `párrafo ${n}`) }
    }
    if (regionPick) return { anchor: regionPick.anchor, name: regionName(regionPick, sels), text: regionPick.text ?? '', where: regionPick.anchor.kind === 'pdf' ? tr(`page ${regionPick.anchor.page + 1}`, `página ${regionPick.anchor.page + 1}`) : tr('part of the image', 'parte de la imagen') }
    if (avMarking && isComplete(avPending)) {
      const { beginMs, endMs } = avPending
      return { anchor: { kind: 'av', beginMs, endMs }, name: avQuoteName(source, beginMs, endMs), text: source.transcripts.map((t) => textBetween(t, beginMs, endMs)).find(Boolean) ?? '', where: avSpanLabel(beginMs, endMs) }
    }
    return null
  })()
  const dropPick = () => {
    window.getSelection()?.removeAllRanges()
    setTextPickState(null)
    setRegionPick(null)
    setAvMarking(false)
  }

  /** Marks the passage with what was chosen for it, as a single change, and leaves it active. */
  const mark = (m: Marking) => {
    if (!marking) return
    const ctx = { userId: edit.userId }
    const args = [m.codeIds ?? [], m.newCode ? [m.newCode] : []] as const
    const cmd = marking.anchor.kind === 'text' ? cmdCreateTextQuotation(p, ctx, source.id, marking.anchor.start, marking.anchor.end, ...args) : cmdCreateQuotation(p, ctx, source.id, marking.anchor, marking.name, ...args)
    const after = applyOps(p, cmd.do)
    const id = cmd.quotationId
    const more =
      m.note !== undefined
        ? cmdUpdateQuotation(after, id, { description: m.note })
        : m.finding && 'claim' in m.finding
          ? cmdCreateFinding(ctx, m.finding.claim, { support: [id] })
          : m.finding
            ? cmdSetStance(after, m.finding.id, [id], m.finding.stance)
            : null
    const label = m.suggested ? `${cmd.label} ${tr('(suggested by the AI on this computer)', '(sugerido por la IA de este computador)')}` : cmd.label
    edit.run(more ? combine(`${label} · ${more.label}`, [cmd, more]) : { ...cmd, label })
    m.codeIds?.forEach(edit.touchCode)
    if (avMarking) setAvDraft(null)
    pick(id)
  }
  const seek = (ms: number | undefined) => {
    const el = mediaRef.current
    if (!el || ms === undefined) return
    stopPlaying()
    el.currentTime = ms / 1000
    setNowMs(ms)
  }
  const onTime = (e: SyntheticEvent<HTMLMediaElement>) => setNowMs(e.currentTarget.currentTime * 1000)
  const onDuration = (e: SyntheticEvent<HTMLMediaElement>) => {
    const d = e.currentTarget.duration
    if (mediaUrl && Number.isFinite(d) && d > 0) setMedia({ url: mediaUrl, durationMs: Math.round(d * 1000) })
  }

  // ── Timeline (audio and video) ──
  const isAv = source.kind === 'audio' || source.kind === 'video'
  const avGroups = groups.filter((g) => g[0].anchor.kind === 'av')
  const barTitle = (g: Selection[], s: Span) => {
    const codes = [...new Set(g.flatMap((q) => codesOf(p, q).map((c) => c.name)))]
    return [g[0].name || tr('Quote', 'Cita'), avSpanLabel(s.beginMs, s.endMs), codes.join(', ') || tr('no code', 'sin código')].join(' · ')
  }
  const bars: TimelineBar[] = avGroups.map((g) => {
    const a = g[0].anchor as Extract<Anchor, { kind: 'av' }>
    const span = { beginMs: a.beginMs, endMs: a.endMs }
    return { key: g[0].id, span, color: selectionColor(p, g[0]), title: barTitle(g, span) }
  })
  const faint: TimelineBar[] = groups.flatMap((g) => {
    const a = g[0].anchor
    if (a.kind !== 'transcript' || a.beginMs === undefined || a.endMs === undefined || a.endMs <= a.beginMs) return []
    const span = { beginMs: a.beginMs, endMs: a.endMs }
    return [{ key: g[0].id, span, color: selectionColor(p, g[0]), title: tr(`Transcript · ${barTitle(g, span)}`, `Transcripción · ${barTitle(g, span)}`) }]
  })
  const activeKey = activeGroup && [...bars, ...faint].find((b) => b.key === activeGroup[0].id)?.key
  const groupOf = (key: string) => groups.find((g) => g[0].id === key) ?? []
  const nowAt = () => {
    const el = mediaRef.current
    return el ? el.currentTime * 1000 : (nowMs ?? 0)
  }
  const openAvMarking = (span: Span) => {
    window.getSelection()?.removeAllRanges()
    setTextPickState(null)
    if (activeSelectionId) closeQuote()
    setAvDraft({ sourceId: source.id, span, marking: true })
  }
  const markAv = (which: 'begin' | 'end') => {
    if (durationMs === null) return
    const next = markPending(avPending, which, Math.min(nowAt(), durationMs))
    if (isComplete(next)) openAvMarking(next)
    else setAvDraft({ sourceId: source.id, span: next, marking: false })
  }
  const adjustAv = (key: string, s: Span) => edit.run(cmdUpdateAvSpan(p, groupOf(key).map((q) => q.id), s.beginMs, s.endMs))

  // I and O keys: mark start and end at the current time; Esc discards the segment (if its panel is open, the
  // first Esc closes the panel).
  useEffect(() => {
    if (!isAv || durationMs === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      const k = e.key.toLowerCase()
      if (k === 'i' || k === 'o') {
        e.preventDefault()
        markAv(k === 'i' ? 'begin' : 'end')
      } else if (e.key === 'Escape' && avPending && !avMarking) setAvDraft(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Esc outside a field: cancels “Delete document”, then the passage being marked, then closes the chosen phrase.
  useEffect(() => {
    if (!deleting && !marking && !activeGroup) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (deleting) setAskDelete(null)
      else if (marking) dropPick()
      else closeQuote()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const title = docLabel(source)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [details, setDetails] = useState<string | null>(null)
  const inText = source.kind === 'text' && source.text !== undefined
  const interview = isInterview(p, source)
  const legend = inText ? labelsIn(p, source) : []
  const show = (g: Selection[]) => {
    pick(g[0].id)
    playSel(g[0])
  }

  const right: ReactNode = marking ? (
    <NewPhrase key={JSON.stringify(marking.anchor)} p={p} source={source} edit={edit} where={marking.where} text={marking.text} showText={marking.anchor.kind === 'pdf' || marking.anchor.kind === 'av'} onMark={mark} onCancel={dropPick} />
  ) : activeGroup ? (
    <>
      <PhrasePanel key={activeGroup[0].id} p={p} source={source} group={activeGroup} num={numOf(activeGroup)} showText={activeGroup[0].anchor.kind !== 'text' && activeGroup[0].anchor.kind !== 'transcript'} go={go} edit={edit} onClose={closeQuote} />
      {inText && <p className="tip wide-only">{tr('To mark another phrase, select it in the text.', 'Para marcar otra frase, selecciónala en el texto.')}</p>}
    </>
  ) : (
    <>
      <p className="tip first">{HOW_TO_MARK[source.kind]}</p>
      {groups.length > 0 && (
        <div className="wide-only">
          <h4 className="again">{tr('Marked here', 'Marcadas aquí')}</h4>
          <ol className="phrase-list">
            {groups.map((g) => (
              <li key={g[0].id}>
                <button onClick={() => show(g)}>
                  <span className="phrase-line">{quoteText(p, g[0]).trim() || g[0].name || quoteWhere(g[0], source)}</span>
                  <small>
                    {[...new Map(g.flatMap((q) => codesOf(p, q)).map((c) => [c.id, c])).values()].map((c) => (
                      <span key={c.id} className="lab" style={{ ['--c' as string]: codeColor(c) }}>
                        {c.name}
                      </span>
                    ))}
                    {source.kind !== 'text' && <span>{quoteWhere(g[0], source)}</span>}
                  </small>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  )

  return (
    <Frame left={<Material p={p} go={go} activeId={source.id} />} leftLabel={title} right={right} sheet={!!marking || !!activeGroup} className={`read docview${inText ? '' : ' wide'}`}>
        <header className="doc-head">
          <div className="with-menu">
            {renaming === source.id ? (
              <DraftInput key={source.id} autoFocus className="title-edit" value={source.name} required onCommit={(v) => edit.run(cmdUpdateSource(p, source.id, { name: v }))} onDone={() => setRenaming(null)} />
            ) : (
              <h1 title={source.name}>{title}</h1>
            )}
            <MoreMenu
              label={tr('More document actions', 'Más acciones del documento')}
              items={[
                ...(inText && fixing !== source.id
                  ? [
                      {
                        label: tr('Correct the text', 'Corregir el texto'),
                        hint: tr('Fix mistakes without losing the phrases', 'Arreglar errores sin perder las frases'),
                        icon: PencilLine,
                        onSelect: () => {
                          dropPick()
                          setFixing(source.id)
                        },
                      },
                    ]
                  : []),
                { label: tr('Change the name', 'Cambiar el nombre'), icon: TextCursorInput, onSelect: () => setRenaming(source.id) },
                { label: tr('Groups and variables', 'Grupos y variables'), hint: tr('Age, area, position… to compare later', 'Edad, zona, cargo… para comparar después'), icon: Info, onSelect: () => setDetails(source.id) },
                {
                  label: interview ? tr('It is not an interview', 'No es una entrevista') : tr('It is an interview', 'Es una entrevista'),
                  hint: interview ? tr('It will not count in “Who says what”', 'No contará en «Quién dice qué»') : tr('It will count in “Who says what”', 'Contará en «Quién dice qué»'),
                  icon: MessagesSquare,
                  onSelect: () => edit.run(cmdSetDocRole(p, { userId: edit.userId }, source.id, interview ? 'other' : 'interview')),
                },
                { label: tr('Delete document…', 'Eliminar documento…'), icon: Trash2, danger: true, onSelect: () => setAskDelete(source.id) },
              ]}
            />
          </div>
          {deleting && (
            <div className="doc-confirm" role="alertdialog" aria-label={tr('Delete document', 'Eliminar documento')}>
              <span>
                {quoteCount
                  ? tr(`“${source.name}” will be deleted with its ${quoteCount === 1 ? 'phrase' : `${quoteCount} phrases`}, also from your findings. Labels and memos stay.`, `Se eliminará «${source.name}» con ${quoteCount === 1 ? 'su frase' : `sus ${quoteCount} frases`}, también de tus hallazgos. Las etiquetas y los memos quedan.`)
                  : tr(`“${source.name}” will be deleted.`, `Se eliminará «${source.name}».`)}
              </span>
              <span className="doc-confirm-buttons">
                <button className="ghost small" ref={focusQuietly} onClick={() => setAskDelete(null)}>
                  {tr('Cancel', 'Cancelar')}
                </button>
                <button
                  className="danger small"
                  onClick={() => {
                    setAskDelete(null)
                    edit.run(cmdDeleteSource(p, source.id))
                    go({ tab: 'documentos' })
                  }}
                >
                  {tr('Yes, delete', 'Sí, eliminar')}
                </button>
              </span>
            </div>
          )}
          {source.description && <p className="muted">{source.description}</p>}
          {details === source.id && <DocumentDetails p={p} source={source} edit={edit} go={go} onDone={() => setDetails(null)} />}
          <MemoChips p={p} ids={source.noteIds} go={go} />
          {legend.length > 0 && (
            <p className="legend" aria-label={tr('Labels in this text', 'Etiquetas en este texto')}>
              {legend.map((c) => (
                <span key={c.id} style={{ ['--c' as string]: codeColor(c) }}>
                  {c.name}
                </span>
              ))}
            </p>
          )}
        </header>

        {source.kind === 'picture' && (
          <PictureWithRegions
            url={mediaUrl}
            sels={sels.filter((s) => s.anchor.kind === 'picture')}
            p={p}
            activeId={activeSelectionId}
            onPick={pick}
            pending={regionPick?.anchor.kind === 'picture' ? regionPick.anchor : undefined}
            onDraw={drawRegion}
            onEdit={editRegion}
          />
        )}

        {source.kind === 'pdf' && source.mediaFile?.status === 'ok' && source.mediaFile.zipEntry && (
          <PdfWithRegions
            key={source.mediaFile.zipEntry}
            archive={archive}
            file={source.mediaFile}
            openUrl={mediaUrl}
            sels={sels}
            p={p}
            activeId={activeSelectionId}
            onPick={pick}
            pending={regionPick?.anchor.kind === 'pdf' ? regionPick.anchor : undefined}
            onDraw={drawRegion}
            onEdit={editRegion}
          />
        )}

        {(source.kind === 'audio' || source.kind === 'video') && mediaUrl && (
          <div className={`av-player ${source.kind}`}>
            {source.kind === 'audio' ? (
              <audio ref={mediaRef as RefObject<HTMLAudioElement>} src={mediaUrl} controls className="media" onTimeUpdate={onTime} onSeeking={onSeeking} onPause={stopPlaying} onLoadedMetadata={onDuration} onDurationChange={onDuration} />
            ) : (
              <video ref={mediaRef as RefObject<HTMLVideoElement>} src={mediaUrl} controls className="media" onTimeUpdate={onTime} onSeeking={onSeeking} onPause={stopPlaying} onLoadedMetadata={onDuration} onDurationChange={onDuration} />
            )}
            {durationMs !== null && (
              <AvTimeline
                trackRef={trackRef}
                durationMs={durationMs}
                nowMs={Math.min(nowMs ?? 0, durationMs)}
                bars={bars}
                faint={faint}
                activeKey={activeKey}
                pending={avPending}
                coding={avMarking}
                stopAtMs={playing?.endMs ?? null}
                onKeepPlaying={stopPlaying}
                onSeek={seek}
                onPick={(key) => {
                  pick(key)
                  playSel(p.selections[key])
                }}
                onAdjust={adjustAv}
                onDraw={openAvMarking}
                onNudge={(span) => setAvDraft((d) => (d && d.sourceId === source.id ? { ...d, span } : d))}
                onMark={markAv}
                onCode={() => {
                  if (isComplete(avPending)) openAvMarking(avPending)
                }}
                onCancel={() => setAvDraft(null)}
              />
            )}
          </div>
        )}
        {(source.kind === 'audio' || source.kind === 'video') && source.transcripts.length === 0 && <TranscriptLoader p={p} archive={archive} source={source} edit={edit} />}

        {source.kind !== 'text' && source.mediaFile?.status !== 'ok' && (
          <div className="missing">
            <strong>{tr('The file is not included in the QDPX.', 'El archivo no viene dentro del QDPX.')}</strong>
            <span>
              {tr('Original path:', 'Ruta original:')} <code>{source.mediaFile?.declaredPath ?? '—'}</code>
            </span>
            {p.basePath && (
              <span>
                {tr('Project base folder:', 'Carpeta base del proyecto:')} <code>{p.basePath}</code>
              </span>
            )}
            <span className="muted small">{tr('The quotes and codes were imported; the file can be added by hand later.', 'Las citas y códigos sí se importaron; el archivo se podrá agregar a mano.')}</span>
          </div>
        )}

        {source.text !== undefined && (
          <>
            {source.kind === 'pdf' && <h3 className="section-title">{tr('Text extracted from the PDF', 'Texto extraído del PDF')}</h3>}
            {fixing === source.id ? (
              <SegmentEditor
                segments={paragraphSegments(source.text)}
                quotes={sels.flatMap((q) => (q.anchor.kind === 'text' ? [q.anchor] : []))}
                build={(bodies) => cmdEditSourceText(p, source.id, bodies)}
                edit={edit}
                onDone={() => setFixing(null)}
                note={source.richFile ? tr('The original Word file no longer matches the text: only the corrected text will be exported.', 'El Word original ya no coincide con el texto: se exportará solo el texto corregido.') : undefined}
              />
            ) : (
              <HighlightedText
                text={source.text}
                ranges={textRanges}
                activeId={activeSelectionId}
                onPick={pick}
                reveal={reveal?.transcriptId ? undefined : reveal}
                onSelectText={setTextPick}
                numbered={inText}
                isQuestion={inText ? (line) => isQuestionLine(source, line) : undefined}
                picked={textPick && !textPick.transcriptId ? textPick : undefined}
              />
            )}
          </>
        )}
        {source.kind === 'text' && source.text === undefined && (
          <div className="missing">
            <strong>{tr('The text of this document was not found.', 'No se encontró el texto de este documento.')}</strong>
            <span>
              {tr('Declared path:', 'Ruta declarada:')} <code>{source.textFile?.declaredPath ?? '—'}</code>
            </span>
          </div>
        )}

        {source.transcripts.map((t) => (
          <div key={t.id} className="transcript">
            <div className="transcript-head">
              <DraftInput key={t.id} className="transcript-name" value={t.name} required onCommit={(v) => edit.run(cmdRenameTranscript(p, source.id, t.id, v))} />
              <span className="muted small">{fixing === t.id ? tr('Correcting', 'Corrigiendo') : t.syncPoints.length ? tr('Click the text to listen from there', 'Clic en el texto para escuchar desde ahí') : tr('No timestamps', 'Sin marcas de tiempo')}</span>
              {t.text !== undefined && fixing !== t.id && (
                <button
                  className="ghost small"
                  title={tr('Correct mistakes in the transcript without losing the phrases', 'Corregir errores de la transcripción sin perder las frases')}
                  onClick={() => {
                    dropPick()
                    setFixing(t.id)
                  }}
                >
                  {tr('Correct', 'Corregir')}
                </button>
              )}
              <ConfirmDelete
                label={tr('Remove', 'Quitar')}
                question={(() => {
                  const n = sels.filter((q) => q.anchor.kind === 'transcript' && q.anchor.transcriptId === t.id).length
                  return n ? tr(`It will be removed with its ${n === 1 ? 'phrase' : `${n} phrases`}. Remove the transcript?`, `Se quitará con ${n === 1 ? 'su frase' : `sus ${n} frases`}. ¿Quitar la transcripción?`) : tr('Remove the transcript?', '¿Quitar la transcripción?')
                })()}
                onConfirm={() => edit.run(cmdDeleteTranscript(p, source.id, t.id))}
              />
            </div>
            {t.text !== undefined && fixing === t.id && (
              <SegmentEditor
                segments={editableSegments(t)}
                quotes={sels.flatMap((q) => (q.anchor.kind === 'transcript' && q.anchor.transcriptId === t.id ? [q.anchor] : []))}
                build={(bodies) => cmdEditTranscript(p, source.id, t.id, bodies)}
                edit={edit}
                onDone={() => setFixing(null)}
                onSeek={t.syncPoints.length && mediaUrl ? seek : undefined}
              />
            )}
            {t.text !== undefined && fixing !== t.id && (
              <HighlightedText
                text={t.text}
                activeId={activeSelectionId}
                onSelectText={(pk) => setTextPick(pk ? { ...pk, transcriptId: t.id } : null)}
                playing={nowMs !== null && t.syncPoints.length ? spanAt(t, nowMs) : undefined}
                onTextClick={t.syncPoints.length && mediaUrl ? (pos) => seek(timeAt(t, pos)) : undefined}
                onPick={(id) => {
                  pick(id)
                  playSel(p.selections[id])
                }}
                picked={textPick?.transcriptId === t.id ? textPick : undefined}
                reveal={reveal?.transcriptId === t.id ? reveal : undefined}
                ranges={sels.filter((s) => s.anchor.kind === 'transcript' && s.anchor.transcriptId === t.id).map(toRange)}
              />
            )}
          </div>
        ))}
        {(source.kind === 'audio' || source.kind === 'video') && source.transcripts.length > 0 && <TranscriptLoader p={p} archive={archive} source={source} edit={edit} compact />}
    </Frame>
  )
}

const HOW_TO_MARK: Record<Source['kind'], string> = {
  text: tr('To mark a phrase, select it in the text. Click a marked one to see it here.', 'Para marcar una frase, selecciónala en el texto. Toca una marcada para verla aquí.'),
  pdf: tr('To mark something, drag over it on the page. Click a marked phrase to see it here.', 'Para marcar algo, arrastra sobre la página. Toca una frase marcada para verla aquí.'),
  picture: tr('To mark a part of the image, drag over it. Click a marked part to see it here.', 'Para marcar una parte de la imagen, arrastra sobre ella. Toca una marcada para verla aquí.'),
  audio: tr('To mark a part, drag over the timeline or select it in the transcript.', 'Para marcar una parte, arrastra sobre la línea de tiempo o selecciónala en la transcripción.'),
  video: tr('To mark a part, drag over the timeline or select it in the transcript.', 'Para marcar una parte, arrastra sobre la línea de tiempo o selecciónala en la transcripción.'),
}

/** Name of a new region: the PDF text it covers or, if there is none, “Region N” (N = next one in the document). */
function regionName(d: RegionDraft, sels: Selection[]): string {
  if (d.text) return pdfQuoteName(d.text)
  const n = sels.filter((s) => s.anchor.kind === 'pdf' || s.anchor.kind === 'picture').length + 1
  return d.anchor.kind === 'pdf' ? tr(`Region ${n} (page ${d.anchor.page + 1})`, `Región ${n} (página ${d.anchor.page + 1})`) : tr(`Region ${n}`, `Región ${n}`)
}

/** Focuses “Cancel” when asking for confirmation, without scrolling the page (stable ref: only when it appears). */
function focusQuietly(el: HTMLButtonElement | null) {
  el?.focus({ preventScroll: true })
}
