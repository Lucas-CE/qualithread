import { List, PanelRight, PencilLine, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type RefObject, type SyntheticEvent } from 'react'
import { tr } from '../../i18n.ts'
import type { Anchor, Archive, Code, Project, Selection, Source } from '../../qdpx/model.ts'
import { paragraphSegments } from '../../qdpx/textEdit.ts'
import { editableSegments, spanAt, textBetween, timeAt } from '../../qdpx/transcripts.ts'
import { cmdCreateQuotation, cmdCreateTextQuotation, cmdDeleteSource, cmdUpdateRegion, cmdUpdateSource, makeCode, quotationName } from '../../store/commands.ts'
import { cmdEditSourceText } from '../../store/correct.ts'
import { avQuoteName, avSpanLabel, cmdDeleteTranscript, cmdEditTranscript, cmdRenameTranscript, cmdUpdateAvSpan } from '../../store/media.ts'
import { ConfirmDelete, DraftInput, type Edit } from '../edit.tsx'
import './document.css'
import { codeColor, codesOf, groupSelections, nextColor, selectionColor } from '../helpers.ts'
import { MemoChips } from '../MemoChips.tsx'
import type { Go } from '../nav.ts'
import { HighlightedText, type Range, type TextPick } from './HighlightedText.tsx'
import { PdfWithRegions, type RegionDraft } from './PdfView.tsx'
import { PictureWithRegions } from './PictureView.tsx'
import { QuoteCard } from './QuoteCard.tsx'
import { SelectionToolbar } from './SelectionToolbar.tsx'
import { useObjectUrl } from './useObjectUrl.ts'
import { AvTimeline, type TimelineBar } from './AvTimeline.tsx'
import { isComplete, markPending, reachedEnd, spanRect, type PendingSpan, type Span } from './avTimeline.ts'
import { DocumentDetails } from './DocumentDetails.tsx'
import { TranscriptLoader } from './TranscriptLoader.tsx'
import { SegmentEditor } from './SegmentEditor.tsx'
import { MoreMenu } from './MoreMenu.tsx'
import { documentNumber, quoteNumbers } from './quoteId.ts'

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
  reveal?: { start: number; end: number }
  go: Go
  edit: Edit
}) {
  const sels = useMemo(() => source.selectionIds.map((id) => p.selections[id]).filter(Boolean), [p, source])
  const groups = useMemo(() => groupSelections(sels), [sels])
  const mediaUrl = useObjectUrl(archive, source.mediaFile)
  const mediaRef = useRef<HTMLMediaElement>(null)
  const pick = (id: string) => go({ tab: 'documentos', sourceId: source.id, selectionId: id })
  const [textPick, setTextPickState] = useState<Pick | null>(null)
  const [nowMs, setNowMs] = useState<number | null>(null)
  /** transcript being corrected (ids are unique in the project) */
  const [fixing, setFixing] = useState<string | null>(null)
  const [regionPick, setRegionPick] = useState<RegionDraft | null>(null)
  // When marking with the keyboard (Enter on a region or a new segment), the code toolbar takes the focus: each new
  // value focuses it again; 0 = no (with the mouse, the focus is not taken from anything).
  const [codeFocus, setCodeFocus] = useState(0)
  // Audio or video segment being marked (remembered with its document: it does not carry over when switching
  // documents) and, if open, the position of the code toolbar to code it.
  const [avDraft, setAvDraft] = useState<{ sourceId: string; span: PendingSpan; rect: TextPick['rect'] | null } | null>(null)
  const avPending = avDraft?.sourceId === source.id ? avDraft.span : null
  const avRect = avDraft?.sourceId === source.id ? avDraft.rect : null
  const setAvRect = (rect: TextPick['rect'] | null) => setAvDraft((d) => (d ? { ...d, rect } : d))
  const [media, setMedia] = useState<{ url: string; durationMs: number } | null>(null)
  const durationMs = media && media.url === mediaUrl ? media.durationMs : null
  const trackRef = useRef<HTMLDivElement>(null)
  // A text selection, a drawn region and a segment do not coexist: choosing one discards the others.
  const setTextPick = (t: Pick | null) => {
    setTextPickState(t)
    if (t) {
      setCodeFocus(0)
      setRegionPick(null)
      setAvRect(null)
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
    setCodeFocus((n) => (d.kb ? n + 1 : 0))
  }

  const [marginPref, setMargin] = useMarginPref()
  // The margin is for text documents: there it replaces the quote list (in PDFs, images and audio the quotes are
  // regions or time segments, which the margin does not show).
  const margin = marginPref && source.kind === 'text' && source.text !== undefined
  const activeGroup = activeSelectionId ? groups.find((g) => g.some((s) => s.id === activeSelectionId)) : undefined
  // “Quote 3:12”: number of the document and of the quote in reading order (what is used to cite it in a report).
  const quoteNums = useMemo(() => quoteNumbers(sels), [sels])
  const docNum = documentNumber(p, source.id)
  const numOf = (g: Selection[]) => {
    const quote = quoteNums.get(g[0].id)
    return quote ? { doc: docNum, quote } : undefined
  }
  const closeQuote = () => go({ tab: 'documentos', sourceId: source.id })
  const [askDelete, setAskDelete] = useState<string | null>(null)
  const deleting = askDelete === source.id
  const quoteCount = sels.filter((q) => q.anchor.kind !== 'whole').length
  const toRange = (s: Selection): Range => ({
    id: s.id,
    start: (s.anchor as { start: number }).start,
    end: (s.anchor as { end: number }).end,
    color: selectionColor(p, s),
    labels: codesOf(p, s).map((c) => ({ name: c.name, color: codeColor(c) })),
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

  /** Creates the quote for the selected text or the drawn region with these codes (or none) and leaves it active. */
  const createQuote = (codeIds: string[], newCodes: Code[] = [], note?: string) => {
    const ctx = { userId: edit.userId }
    let cmd
    let av = false
    const transcript = textPick?.transcriptId ? source.transcripts.find((t) => t.id === textPick.transcriptId) : undefined
    if (textPick && transcript) {
      const { start, end } = textPick
      const anchor = { kind: 'transcript' as const, transcriptId: transcript.id, start, end, beginMs: timeAt(transcript, start), endMs: timeAt(transcript, end) }
      cmd = cmdCreateQuotation(p, ctx, source.id, anchor, quotationName((transcript.text ?? '').slice(start, end)), codeIds, newCodes)
    } else if (textPick) cmd = cmdCreateTextQuotation(p, ctx, source.id, textPick.start, textPick.end, codeIds, newCodes)
    else if (regionPick) cmd = cmdCreateQuotation(p, ctx, source.id, regionPick.anchor, regionName(regionPick, sels), codeIds, newCodes)
    else if (avRect && isComplete(avPending)) {
      const { beginMs, endMs } = avPending
      cmd = cmdCreateQuotation(p, ctx, source.id, { kind: 'av', beginMs, endMs }, avQuoteName(source, beginMs, endMs), codeIds, newCodes)
      av = true
    } else return
    edit.run(note ? { ...cmd, label: `${cmd.label} ${note}` } : cmd)
    codeIds.forEach(edit.touchCode)
    window.getSelection()?.removeAllRanges()
    setTextPickState(null)
    setRegionPick(null)
    setCodeFocus(0)
    if (av) setAvDraft(null)
    pick(cmd.quotationId)
  }
  const pickRect =
    textPick?.rect ??
    (regionPick && { top: regionPick.screen.top, left: regionPick.screen.left, bottom: regionPick.screen.bottom, right: regionPick.screen.right }) ??
    (avRect && isComplete(avPending) ? avRect : null)
  const pickSource = textPick?.transcriptId ? source.transcripts.find((t) => t.id === textPick.transcriptId)?.text : source.text
  const pickText =
    textPick && pickSource !== undefined
      ? pickSource.slice(textPick.start, textPick.end)
      : regionPick
        ? (regionPick.text ?? '')
        : isComplete(avPending)
          ? (source.transcripts.map((t) => textBetween(t, avPending.beginMs, avPending.endMs)).find(Boolean) ?? '')
          : ''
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
  const openAvToolbar = (span: Span) => {
    const track = trackRef.current
    if (!track || durationMs === null) return
    window.getSelection()?.removeAllRanges()
    setTextPickState(null)
    setAvDraft({ sourceId: source.id, span, rect: spanRect(track, span, durationMs) })
  }
  const markAv = (which: 'begin' | 'end') => {
    if (durationMs === null) return
    setCodeFocus(0)
    const next = markPending(avPending, which, Math.min(nowAt(), durationMs))
    if (isComplete(next)) openAvToolbar(next)
    else setAvDraft({ sourceId: source.id, span: next, rect: null })
  }
  /** Where the pending segment is in the window now (the code toolbar follows it when the page scrolls). */
  const followAv = () => (trackRef.current && durationMs !== null && isComplete(avPending) ? spanRect(trackRef.current, avPending, durationMs) : null)
  const adjustAv = (key: string, s: Span) => edit.run(cmdUpdateAvSpan(p, groupOf(key).map((q) => q.id), s.beginMs, s.endMs))

  // I and O keys: mark start and end at the current time; Esc discards the segment (if the code toolbar is open, the
  // first Esc closes the toolbar).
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
      } else if (e.key === 'Escape' && avPending && !avRect) setAvDraft(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Esc outside a field: first it cancels “Delete document”; otherwise, it closes the quote card in the margin (the
  // code toolbar, if open, closes earlier with its own Esc).
  const quoteOpen = margin && !!activeGroup && activeGroup[0].anchor.kind === 'text'
  useEffect(() => {
    if (!deleting && !quoteOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || pickRect) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (deleting) setAskDelete(null)
      else closeQuote()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const listRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    listRef.current?.querySelector('.quote.active')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeSelectionId])

  return (
    <div className="docview">
      <div className="doc-main">
        <header className={`doc-head${margin ? ' with-margin' : ''}${source.kind !== 'text' ? ' wide' : ''}`}>
          <div className="doc-title-row">
            <span className="kind">{KIND[source.kind]}</span>
            <div className="doc-tools">
              {source.kind === 'text' && source.text !== undefined && (
                <div className="seg doc-mode" role="group" aria-label={tr('How to view the quotes', 'Cómo ver las citas')}>
                  <button
                    className={`ghost small${margin ? ' on' : ''}`}
                    aria-pressed={margin}
                    title={tr('Codes next to the text, level with each quote', 'Los códigos al lado del texto, a la altura de cada cita')}
                    onClick={() => setMargin(true)}
                  >
                    <PanelRight size={14} />
                    {tr('Margin', 'Margen')}
                  </button>
                  <button
                    className={`ghost small${margin ? '' : ' on'}`}
                    aria-pressed={!margin}
                    title={tr('All quotes in a list on the right', 'Todas las citas en una lista a la derecha')}
                    onClick={() => setMargin(false)}
                  >
                    <List size={14} />
                    {tr('List', 'Lista')}
                  </button>
                </div>
              )}
              <MoreMenu
                label={tr('More document actions', 'Más acciones del documento')}
                items={[
                  ...(source.kind === 'text' && source.text !== undefined && fixing !== source.id
                    ? [
                        {
                          label: tr('Correct the text', 'Corregir el texto'),
                          hint: tr('Fix mistakes without losing the quotes', 'Arreglar errores sin perder las citas'),
                          icon: PencilLine,
                          onSelect: () => {
                            setTextPick(null)
                            setFixing(source.id)
                          },
                        },
                      ]
                    : []),
                  { label: tr('Delete document…', 'Eliminar documento…'), icon: Trash2, danger: true, onSelect: () => setAskDelete(source.id) },
                ]}
              />
            </div>
          </div>
          <DraftInput key={source.id} className="title-edit" value={source.name} required onCommit={(v) => edit.run(cmdUpdateSource(p, source.id, { name: v }))} />
          {deleting && (
            <div className="doc-confirm" role="alertdialog" aria-label={tr('Delete document', 'Eliminar documento')}>
              <span>
                {quoteCount
                  ? tr(`“${source.name}” will be deleted with its ${quoteCount === 1 ? 'quote' : `${quoteCount} quotes`}. Codes and memos stay.`, `Se eliminará «${source.name}» con sus ${quoteCount} citas. Los códigos y memos quedan.`)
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
          <DocumentDetails p={p} source={source} edit={edit} go={go} />
          <MemoChips p={p} ids={source.noteIds} go={go} />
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
                coding={!!avRect}
                stopAtMs={playing?.endMs ?? null}
                onKeepPlaying={stopPlaying}
                onSeek={seek}
                onPick={(key) => {
                  pick(key)
                  playSel(p.selections[key])
                }}
                onAdjust={adjustAv}
                onDraw={(span, rect) => {
                  window.getSelection()?.removeAllRanges()
                  setTextPickState(null)
                  setCodeFocus(0)
                  setAvDraft({ sourceId: source.id, span, rect })
                }}
                onNudge={(span) => setAvDraft((d) => (d && d.sourceId === source.id ? { ...d, span } : d))}
                onMark={markAv}
                onCode={(kb) => {
                  if (!isComplete(avPending)) return
                  openAvToolbar(avPending)
                  setCodeFocus((n) => (kb ? n + 1 : 0))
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
            {margin &&
              groups
                .filter((g) => g[0].anchor.kind === 'whole')
                .map((g) => (
                  <ol key={g[0].id} className="quote-list whole-doc">
                    <QuoteCard p={p} group={g} source={source} active={g.some((s) => s.id === activeSelectionId)} go={go} edit={edit} onClick={() => pick(g[0].id)} num={numOf(g)} />
                  </ol>
                ))}
            {source.kind === 'text' && sels.length === 0 && fixing !== source.id && (
              <p className="hint">{tr('Select a passage of the text to create your first quote.', 'Selecciona un fragmento del texto para crear tu primera cita.')}</p>
            )}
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
                prefix={source.id}
                reveal={reveal}
                onSelectText={setTextPick}
                margin={margin}
                activeCard={
                  margin && activeGroup && activeGroup[0].anchor.kind === 'text' ? (
                    <QuoteCard
                      key={activeGroup[0].id}
                      p={p}
                      group={activeGroup}
                      source={source}
                      active
                      go={go}
                      edit={edit}
                      onClick={() => pick(activeGroup[0].id)}
                      num={numOf(activeGroup)}
                      onClose={closeQuote}
                      inMargin
                    />
                  ) : undefined
                }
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
                  title={tr('Correct mistakes in the transcript without losing the quotes', 'Corregir errores de la transcripción sin perder las citas')}
                  onClick={() => {
                    setTextPick(null)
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
                  return n ? tr(`It will be removed with its ${n === 1 ? 'quote' : `${n} quotes`}. Remove the transcript?`, `Se quitará con sus ${n} citas. ¿Quitar la transcripción?`) : tr('Remove the transcript?', '¿Quitar la transcripción?')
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
                prefix={t.id}
                activeId={activeSelectionId}
                onSelectText={(pk) => setTextPick(pk ? { ...pk, transcriptId: t.id } : null)}
                playing={nowMs !== null && t.syncPoints.length ? spanAt(t, nowMs) : undefined}
                onTextClick={t.syncPoints.length && mediaUrl ? (pos) => seek(timeAt(t, pos)) : undefined}
                onPick={(id) => {
                  pick(id)
                  playSel(p.selections[id])
                }}
                ranges={sels.filter((s) => s.anchor.kind === 'transcript' && s.anchor.transcriptId === t.id).map(toRange)}
              />
            )}
          </div>
        ))}
        {(source.kind === 'audio' || source.kind === 'video') && source.transcripts.length > 0 && <TranscriptLoader p={p} archive={archive} source={source} edit={edit} compact />}
      </div>

      {pickRect && (
        <SelectionToolbar
          p={p}
          pickRect={pickRect}
          selected={pickText}
          recent={edit.recentCodeIds}
          onCode={(codeId) => createQuote([codeId])}
          onSuggested={(codeId) => createQuote([codeId], [], tr('(suggested by the AI on this computer)', '(sugerido por la IA de este computador)'))}
          onCreateCode={(name) => {
            const code = makeCode(name, undefined, nextColor(p))
            createQuote([code.id], [code])
          }}
          onFree={() => createQuote([])}
          follow={!textPick && !regionPick ? followAv : undefined}
          below={!textPick && !regionPick}
          focusKey={codeFocus}
          onClose={() => {
            setCodeFocus(0)
            setTextPickState(null)
            setRegionPick(null)
            setAvRect(null)
          }}
        />
      )}

      {!margin && (
        <aside className="quotes">
          <h3>
            {tr('Quotes', 'Citas')} <span className="muted">({groups.filter((g) => g[0].anchor.kind !== 'whole').length})</span>
          </h3>
          {groups.length === 0 && <p className="muted small">{tr('This document has no quotes.', 'Este documento no tiene citas.')}</p>}
          <ol className="quote-list" ref={listRef}>
            {groups.map((g) => (
              <QuoteCard
                key={g[0].id}
                p={p}
                group={g}
                source={source}
                active={g.some((s) => s.id === activeSelectionId)}
                go={go}
                edit={edit}
                num={numOf(g)}
                onClick={() => {
                  pick(g[0].id)
                  playSel(g[0])
                }}
              />
            ))}
          </ol>
        </aside>
      )}
    </div>
  )
}

const MARGIN_KEY = 'margen-codigos'

/** Code margin preference (on by default), remembered in this browser. */
function useMarginPref(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(MARGIN_KEY) !== '0'
    } catch {
      return true
    }
  })
  const set = (v: boolean) => {
    setOn(v)
    try {
      localStorage.setItem(MARGIN_KEY, v ? '1' : '0')
    } catch {
      // no storage: the preference lasts as long as the session
    }
  }
  return [on, set]
}

const KIND: Record<Source['kind'], string> = {
  text: tr('Text', 'Texto'),
  pdf: 'PDF',
  picture: tr('Image', 'Imagen'),
  audio: tr('Audio', 'Audio'),
  video: tr('Video', 'Video'),
}

/** Name of a new region: the PDF text it covers or, if there is none, “Region N” (N = next one in the document). */
function regionName(d: RegionDraft, sels: Selection[]): string {
  if (d.text) return quotationName(d.text)
  const n = sels.filter((s) => s.anchor.kind === 'pdf' || s.anchor.kind === 'picture').length + 1
  return d.anchor.kind === 'pdf' ? tr(`Region ${n} (page ${d.anchor.page + 1})`, `Región ${n} (página ${d.anchor.page + 1})`) : tr(`Region ${n}`, `Región ${n}`)
}

/** Focuses “Cancel” when asking for confirmation, without scrolling the page (stable ref: only when it appears). */
function focusQuietly(el: HTMLButtonElement | null) {
  el?.focus({ preventScroll: true })
}
