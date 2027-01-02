// "Coming from ATLAS.ti": where each thing from ATLAS.ti is here. A single table feeds the equivalents page and
// the ⌘K search, so that someone coming from there can type the name they know ("Query Tool",
// "code-document table") and reach the place. The ATLAS.ti names are only text for orientation.
// Rule: never point to a place that does not exist; if there is no equivalent, it says "not available yet".

import { fold } from '../analysis/query.ts'
import { ANALYSIS_VIEWS, TAB_LABEL, type Nav } from './nav.ts'
import { tr } from '../i18n.ts'

/** Where an equivalent leads: a screen, a top bar menu or nowhere. */
export type Spot = { nav: Nav } | { ui: UiSpot } | { none: true }

/** Top bar menus that can be opened from the search. */
export const UI_SPOTS = ['exportar', 'codificador'] as const
export type UiSpot = (typeof UI_SPOTS)[number]

export interface Equivalence {
  id: string
  /** name in ATLAS.ti (the one in the English interface, which is the one everybody knows) */
  atlas: string
  /** other names it is known by there, in English or in Spanish, to find it */
  aka: string[]
  /** what it is called here */
  here: string
  spot: Spot
  /** where, inside that screen */
  inside?: string
  /** exact text of the button to look for on that screen (the tests check that it exists) */
  button?: string
  /** one line: how it differs, or what there is instead if it does not exist yet */
  note: string
}

const nav = (n: Nav): Spot => ({ nav: n })
const NONE: Spot = { none: true }

export const EQUIVALENCES: Equivalence[] = [
  // Managers
  {
    id: 'documentos',
    atlas: 'Document Manager',
    aka: ['Documents', 'Primary Documents', 'administrador de documentos', 'gestor de documentos'],
    here: tr('Documents', 'Documentos'),
    spot: nav({ tab: 'documentos' }),
    note: tr("The list is on the left; each document's panel has its groups and variables.", 'La lista está a la izquierda; la ficha de cada documento tiene sus grupos y variables.'),
  },
  {
    id: 'codigos',
    atlas: 'Code Manager',
    aka: ['Codes', 'Code List', 'administrador de códigos', 'gestor de códigos', 'lista de códigos'],
    here: tr('Codes', 'Códigos'),
    spot: nav({ tab: 'codigos' }),
    note: tr('Code tree with subcodes; the code page has the definition, quotes, memos and relations.', 'Árbol de códigos con subcódigos; la ficha tiene definición, citas, memos y relaciones.'),
  },
  {
    id: 'citas',
    atlas: 'Quotation Manager',
    aka: ['Quotations', 'administrador de citas', 'gestor de citas'],
    here: tr('Find quotes', 'Buscar citas'),
    spot: nav({ tab: 'analisis', view: 'citas' }),
    note: tr('All quotes with their context and filters; the filtered list downloads to Word or Excel.', 'Todas las citas con su contexto y filtros; lo filtrado se baja a Word o Excel.'),
  },
  {
    id: 'memos',
    atlas: 'Memo Manager',
    aka: ['Memos', 'administrador de memos', 'gestor de memos'],
    here: 'Memos',
    spot: nav({ tab: 'memos' }),
    note: tr('Same as there; a memo created from a code stays linked to it.', 'Igual que allá; un memo creado desde un código queda ligado a él.'),
  },
  {
    id: 'redes',
    atlas: 'Networks',
    aka: ['Network', 'Network Manager', 'Network Editor', 'administrador de redes', 'redes', 'red'],
    here: tr('Networks', 'Redes'),
    spot: nav({ tab: 'redes' }),
    note: tr('An arrow between two codes is their relation across the whole project: it appears on the code page and in the other networks.', 'Una flecha entre dos códigos es su relación en todo el proyecto: sale en la ficha del código y en las demás redes.'),
  },
  {
    id: 'relaciones',
    atlas: 'Relation Manager',
    aka: ['Relations', 'Code-Code Links', 'administrador de relaciones', 'relaciones'],
    here: tr('Relations between codes', 'Relaciones entre códigos'),
    spot: nav({ tab: 'redes' }),
    inside: tr('dragging from the ● dot of one code to another', 'arrastrar desde el punto ● de un código a otro'),
    note: tr('You create them by drawing in a network, and you choose or type the relation; there is no separate relation manager.', 'Se crean dibujando en una red y la relación se elige o se escribe; no hay un administrador de relaciones aparte.'),
  },
  {
    id: 'grupos-documentos',
    atlas: 'Document Groups',
    aka: ['Document Group Manager', 'grupos de documentos'],
    here: tr('Groups', 'Grupos'),
    spot: nav({ tab: 'grupos' }),
    note: tr('Each document also has variables (age, area…) in its panel, to compare in Codes × documents.', 'Además, cada documento tiene variables (edad, zona…) en su ficha, para comparar en Códigos × documentos.'),
  },
  {
    id: 'grupos-codigos',
    atlas: 'Code Groups',
    aka: ['Code Group Manager', 'grupos de códigos'],
    here: tr('Groups', 'Grupos'),
    spot: nav({ tab: 'grupos' }),
    note: tr('One group can hold both documents and codes.', 'Un mismo grupo puede juntar documentos y códigos.'),
  },
  {
    id: 'carpetas',
    atlas: 'Code Folders',
    aka: ['Categories', 'Subcodes', 'carpetas de códigos', 'categorías', 'subcódigos'],
    here: tr('Codes with subcodes', 'Códigos con subcódigos'),
    spot: nav({ tab: 'codigos' }),
    note: tr('Categories are codes with subcodes (a tree); the analyses can add up the subcodes.', 'Las categorías son códigos con subcódigos (un árbol); los análisis pueden sumar los subcódigos.'),
  },
  {
    id: 'smart-codes',
    atlas: 'Smart Codes',
    aka: ['Smart Code', 'códigos inteligentes', 'código inteligente'],
    here: tr('Not available yet', 'Todavía no existe'),
    spot: NONE,
    note: tr('The closest thing is Find quotes with the same filters, but the query is not saved as a code.', 'Lo más parecido es Buscar citas con los mismos filtros, pero la consulta no se guarda como código.'),
  },
  {
    id: 'smart-groups',
    atlas: 'Smart Groups',
    aka: ['Smart Group', 'grupos inteligentes', 'grupo inteligente'],
    here: tr('Not available yet', 'Todavía no existe'),
    spot: NONE,
    note: tr('Each analysis filters by groups and variables, but calculated groups are not saved.', 'Cada análisis filtra por grupos y variables, pero no se guardan grupos calculados.'),
  },

  // Analysis
  {
    id: 'query-tool',
    atlas: 'Query Tool',
    aka: ['Query', 'Queries', 'herramienta de consulta', 'consulta', 'consultas'],
    here: tr('Find quotes', 'Buscar citas'),
    spot: nav({ tab: 'analisis', view: 'citas' }),
    note: tr('Codes with “any” or “all”, excluded codes, proximity (overlaps, within, near, before, after), documents, groups, variables and author. No nested expressions.', 'Códigos con «alguno» o «todos», excluir códigos, proximidad (se superpone, dentro, cerca, antes, después), documentos, grupos, variables y autor. Sin expresiones anidadas.'),
  },
  {
    id: 'tabla',
    atlas: 'Code-Document Table',
    aka: ['Code Document Table', 'tabla código-documento', 'tabla de códigos-documentos', 'tabla de códigos y documentos'],
    here: tr('Codes × documents', 'Códigos × documentos'),
    spot: nav({ tab: 'analisis', view: 'tabla' }),
    note: tr('Also by group or by variable value; clicking a cell shows exactly its quotes.', 'También por grupo o por valor de variable; clic en una celda muestra exactamente sus citas.'),
  },
  {
    id: 'coocurrencia',
    atlas: 'Code Co-Occurrence Table',
    aka: ['Co-Occurrence Explorer', 'Code Co-Occurrence Explorer', 'Co-Occurrence', 'tabla de co-ocurrencia', 'explorador de co-ocurrencia', 'co-ocurrencia de códigos'],
    here: tr('Co-occurrence', 'Co-ocurrencia'),
    spot: nav({ tab: 'analisis', view: 'coocurrencia' }),
    note: tr('Counts or c coefficient; clicking a cell shows the quotes.', 'Veces o coeficiente c; clic en una celda muestra las citas.'),
  },
  {
    id: 'palabras',
    atlas: 'Word Frequencies',
    aka: ['Word Cloud', 'Word List', 'frecuencia de palabras', 'nube de palabras', 'lista de palabras'],
    here: tr('Words', 'Palabras'),
    spot: nav({ tab: 'analisis', view: 'palabras' }),
    note: tr('Without Spanish stop words; clicking a word searches for it to auto-code it.', 'Sin palabras vacías del español; clic en una palabra la busca para autocodificarla.'),
  },
  {
    id: 'busqueda-texto',
    atlas: 'Text Search',
    aka: ['Search Project', 'búsqueda de texto', 'buscar texto', 'buscar en el proyecto'],
    here: tr('Search', 'Buscar'),
    spot: nav({ tab: 'buscar' }),
    note: tr('Searches the full text of all interviews, transcripts and PDFs, and says in which interviews the word does not appear. No regular expressions.', 'Busca en el texto completo de las entrevistas, las transcripciones y los PDF, y dice en qué entrevistas no aparece la palabra. Sin expresiones regulares.'),
  },
  {
    id: 'autocodificar',
    atlas: 'Search & Code',
    aka: ['Auto Coding', 'Auto-Coding', 'Autocoding', 'codificación automática', 'autocodificación', 'buscar y codificar'],
    here: tr('Auto-code', 'Autocodificar'),
    spot: nav({ tab: 'analisis', view: 'autocodificar' }),
    note: tr('Codes the word, its sentence or its paragraph; you review each passage first, and it is a single undo step.', 'Codifica la palabra, su oración o su párrafo; revisas cada fragmento antes y es un solo paso de deshacer.'),
  },
  {
    id: 'significado',
    atlas: 'Concept Search',
    aka: ['Expert Search', 'Semantic Search', 'búsqueda de conceptos', 'búsqueda experta', 'búsqueda semántica'],
    here: tr('Search by meaning', 'Buscar por significado'),
    spot: nav({ tab: 'analisis', view: 'significado' }),
    note: tr('AI on this computer (nothing is sent over the internet): passages similar to a sentence of yours or to the quotes of a code.', 'IA en este computador (nada sale a internet): fragmentos parecidos a una frase tuya o a las citas de un código.'),
  },
  {
    id: 'ia-codificar',
    atlas: 'AI Coding',
    aka: ['Intentional AI Coding', 'AI Code Suggestions', 'codificación con IA', 'sugerencias de códigos'],
    here: tr('Suggested labels', 'Etiquetas sugeridas'),
    spot: nav({ tab: 'documentos' }),
    inside: tr('when you select text, in the panel on the right', 'al seleccionar texto, en el panel de la derecha'),
    button: tr('Suggested', 'Sugeridos'),
    note: tr('Runs on this computer and only suggests: you choose, and it stays in the history. You can turn it off.', 'Corre en este computador y solo sugiere: tú eliges y queda en el historial. La puedes apagar.'),
  },
  {
    id: 'acuerdo',
    atlas: 'Intercoder Agreement',
    aka: ['Inter-Coder Agreement', 'ICA', 'acuerdo intercodificador', 'acuerdo entre codificadores', 'fiabilidad entre codificadores'],
    here: tr('Intercoder agreement', 'Acuerdo entre codificadores'),
    spot: nav({ tab: 'analisis', view: 'acuerdo' }),
    note: tr("Cohen's κ and Krippendorff's binary α per character, with the disagreements one by one to discuss them.", 'κ de Cohen y α de Krippendorff binario por carácter, con los desacuerdos uno por uno para conversarlos.'),
  },
  {
    id: 'fusionar-proyectos',
    atlas: 'Merge Projects',
    aka: ['Merge Project', 'fusionar proyectos', 'combinar proyectos', 'unir proyectos'],
    here: tr("Bring in another coder's work", 'Traer el trabajo de otro codificador'),
    spot: nav({ tab: 'analisis', view: 'acuerdo' }),
    button: tr("Bring in another coder's work", 'Traer el trabajo de otro codificador'),
    note: tr('From their .qdpx: it shows a summary before touching anything and is undone in one step.', 'Desde su .qdpx: muestra un resumen antes de tocar nada y se deshace en un paso.'),
  },
  {
    id: 'ia-resumenes',
    atlas: 'AI Summaries',
    aka: ['AI Summary', 'resúmenes con IA', 'resumen con IA'],
    here: tr('Not available yet', 'Todavía no existe'),
    spot: NONE,
    note: tr('There are no automatic summaries; the AI here only searches and suggests, and it runs on this computer.', 'No hay resúmenes automáticos; la IA de aquí solo busca y sugiere, y corre en este computador.'),
  },
  {
    id: 'sentimiento',
    atlas: 'Sentiment Analysis',
    aka: ['Opinion Mining', 'análisis de sentimiento', 'análisis de sentimientos'],
    here: tr('Not available yet', 'Todavía no existe'),
    spot: NONE,
    note: tr('There is no automatic sentiment classification.', 'No hay clasificación automática de sentimientos.'),
  },
  {
    id: 'filtros-globales',
    atlas: 'Global Filters',
    aka: ['Global Filter', 'filtros globales', 'filtro global'],
    here: tr('Not available yet', 'Todavía no existe'),
    spot: NONE,
    note: tr('Each analysis is limited to documents, groups or variables on its own; there is no filter that applies to everything at once.', 'Cada análisis se limita a documentos, grupos o variables por su cuenta; no hay un filtro que valga para todo a la vez.'),
  },

  // Coding
  {
    id: 'cita-libre',
    atlas: 'Free Quotation',
    aka: ['Create Free Quotation', 'cita libre', 'crear cita libre'],
    here: tr('Just mark it', 'Solo marcarla'),
    spot: nav({ tab: 'documentos' }),
    inside: tr('when you select text', 'al seleccionar texto'),
    button: tr('Just mark it', 'Solo marcarla'),
    note: tr('Same as there: a quote without a code, to code it later.', 'Igual que allá: una cita sin código, para codificarla después.'),
  },
  {
    id: 'in-vivo',
    atlas: 'Code in Vivo',
    aka: ['In Vivo Coding', 'In-Vivo', 'codificar in vivo', 'código in vivo'],
    here: tr('Use their words as the label', 'Usar sus palabras como etiqueta'),
    spot: nav({ tab: 'documentos' }),
    inside: tr('when you select text', 'al seleccionar texto'),
    button: tr('Use their words as the label', 'Usar sus palabras como etiqueta'),
    note: tr('Creates a code from the selected text; in PDFs, also when you draw a region over text.', 'Crea un código con el texto seleccionado; en PDF, también al dibujar una región sobre texto.'),
  },
  {
    id: 'fusionar-codigos',
    atlas: 'Merge Codes',
    aka: ['Merge Code', 'fusionar códigos', 'unir códigos'],
    here: tr('Merge into…', 'Fusionar con…'),
    spot: nav({ tab: 'codigos' }),
    inside: tr('on the code page', 'en la ficha del código'),
    button: tr('Merge into…', 'Fusionar con…'),
    note: tr('Quotes, subcodes, memos, groups, relations and the definition move over, without duplicates; a single undo.', 'Pasan las citas, subcódigos, memos, grupos, relaciones y definición, sin duplicar; un solo deshacer.'),
  },
  {
    id: 'comentarios',
    atlas: 'Comments',
    aka: ['Comment', 'comentarios', 'comentario'],
    here: tr('Your note', 'Tu nota'),
    spot: nav({ tab: 'documentos' }),
    inside: tr("in the panel of the chosen phrase (a code's comment is its definition, in Labels)", 'en el panel de la frase elegida (el de un código es su definición, en Etiquetas)'),
    note: tr('A document comment is shown if it comes in the .qdpx, but it cannot be edited here yet.', 'El comentario de un documento se ve si viene en el .qdpx, pero todavía no se puede editar aquí.'),
  },
  {
    id: 'hipervinculos',
    atlas: 'Hyperlinks',
    aka: ['Hyperlink', 'Quotation Links', 'hipervínculos', 'hipervínculo', 'vínculos entre citas'],
    here: tr('Links between quotes', 'Vínculos entre citas'),
    spot: nav({ tab: 'documentos' }),
    inside: tr('in the “⋯” menu of the chosen phrase', 'en el menú «⋯» de la frase elegida'),
    button: tr('Link it to another phrase', 'Vincularla con otra frase'),
    note: tr('Contradicts, supports, explains…: they are visible from both quotes and travel in the .qdpx.', 'Contradice, apoya, explica…: se ven desde las dos citas y viajan en el .qdpx.'),
  },
  {
    id: 'margen',
    atlas: 'Margin Area',
    aka: ['Margin', 'área de margen', 'margen'],
    here: tr('Colors on the text', 'Colores en el texto'),
    spot: nav({ tab: 'documentos' }),
    note: tr('Each label paints its phrases in its color, and the list of colors is above the text; clicking a phrase shows its labels on the right.', 'Cada etiqueta pinta sus frases de su color y la lista de colores está arriba del texto; al tocar una frase salen sus etiquetas a la derecha.'),
  },
  {
    id: 'editar-documento',
    atlas: 'Edit Document',
    aka: ['Edit Mode', 'editar documento', 'modo de edición'],
    here: tr('Correct the text', 'Corregir el texto'),
    spot: nav({ tab: 'documentos' }),
    inside: tr('in the “⋯” menu next to the title', 'en el menú «⋯» junto al título'),
    button: tr('Correct the text', 'Corregir el texto'),
    note: tr('Quotes still mark the same words after correcting.', 'Las citas siguen marcando las mismas palabras después de corregir.'),
  },
  {
    id: 'transcripcion',
    atlas: 'Transcription',
    aka: ['Multimedia Transcripts', 'Transcripts', 'Auto Transcription', 'transcripción', 'transcripciones', 'transcribir', 'transcripción automática'],
    here: tr('Synced transcript', 'Transcripción sincronizada'),
    spot: nav({ tab: 'documentos' }),
    inside: tr('in an audio or video: “Load transcript” or “Transcribe on this computer”', 'en un audio o video: «Cargar transcripción» o «Transcribir en este computador»'),
    button: tr('Load transcript', 'Cargar transcripción'),
    note: tr('Load .srt, .vtt or text with times, or transcribe with Whisper on this computer: the audio does not leave it.', 'Carga .srt, .vtt o texto con tiempos, o transcribe con Whisper en este computador: el audio no sale del equipo.'),
  },

  // Project
  {
    id: 'usuarios',
    atlas: 'User Management',
    aka: ['Users', 'Switch User', 'Change User', 'usuarios', 'administración de usuarios', 'cambiar usuario'],
    here: tr('Who is coding?', '¿Quién codifica?'),
    spot: { ui: 'codificador' },
    note: tr('No passwords: each person chooses their name in their copy; renaming or removing people can be undone.', 'Sin contraseñas: cada uno elige su nombre en su copia; renombrar o quitar personas tiene deshacer.'),
  },
  {
    id: 'informes',
    atlas: 'Reports',
    aka: ['Report', 'informes', 'informe', 'crear informe'],
    here: tr('Reports', 'Informes'),
    spot: nav({ tab: 'analisis', view: 'informes' }),
    note: tr('Codebook, quotes by code, memos and full analysis, in Word and Excel.', 'Libro de códigos, citas por código, memos y análisis completo, en Word y Excel.'),
  },
  {
    id: 'excel',
    atlas: 'Excel Export',
    aka: ['Export to Excel', 'exportar a Excel', 'Excel'],
    here: tr('Reports in Excel', 'Informes en Excel'),
    spot: nav({ tab: 'analisis', view: 'informes' }),
    note: tr('What you filter in Find quotes, Codes × documents, co-occurrence and agreement also downloads to Excel.', 'También bajan a Excel lo filtrado en Buscar citas, Códigos × documentos, la co-ocurrencia y el acuerdo.'),
  },
  {
    id: 'exportar-proyecto',
    atlas: 'Project Bundle',
    aka: ['Export Project', 'Project Export', 'QDPX', 'REFI-QDA', 'paquete de proyecto', 'exportar proyecto', 'exportar'],
    here: tr('Whole project (.qdpx)', 'Proyecto completo (.qdpx)'),
    spot: { ui: 'exportar' },
    button: tr('Whole project (.qdpx)', 'Proyecto completo (.qdpx)'),
    note: tr('Open REFI-QDA format, the same one ATLAS.ti exports; it is verified before downloading. It does not read or write .atlproj.', 'Formato abierto REFI-QDA, el mismo que exporta ATLAS.ti; se verifica antes de bajarlo. No lee ni escribe .atlproj.'),
  },
  {
    id: 'libro-codigos',
    atlas: 'Export Codebook',
    aka: ['Codebook', 'Codebook Export', 'QDC', 'libro de códigos', 'exportar libro de códigos'],
    here: tr('Codebook (.qdc)', 'Libro de códigos (.qdc)'),
    spot: { ui: 'exportar' },
    button: tr('Codebook only (.qdc)', 'Solo el libro de códigos (.qdc)'),
    note: tr('In the .qdc standard, or in Word and Excel with the definitions from Reports.', 'En el estándar .qdc, o en Word y Excel con las definiciones desde Informes.'),
  },
  {
    id: 'copias',
    atlas: 'Snapshot',
    aka: ['Backup', 'Project Backup', 'instantánea', 'copia de seguridad', 'copias de seguridad', 'respaldo'],
    here: tr('Backups', 'Copias de seguridad'),
    spot: nav({ tab: 'resumen', section: 'copias' }),
    note: tr('Automatic (on opening and every 10 minutes with changes) and restored from Project and copies; for a copy outside the browser, Export.', 'Automáticas (al abrir y cada 10 minutos con cambios) y se restauran desde Proyecto y copias; para una copia fuera del navegador, Exportar.'),
  },
  {
    id: 'encuestas',
    atlas: 'Survey Import',
    aka: ['Import Survey', 'importar encuesta', 'encuestas'],
    here: tr('Not available yet', 'Todavía no existe'),
    spot: NONE,
    note: tr('Interviews (.docx, .odt, .txt, .md), PDFs, images, audio and video can be added, but not survey spreadsheets.', 'Entran entrevistas (.docx, .odt, .txt, .md), PDF, imágenes, audio y video, pero no planillas de encuestas.'),
  },
]

/** Where it is, in words: "Analysis › Find quotes", "More › Export", "Not available yet". */
export function placeOf(e: Equivalence): string {
  const s = e.spot
  let base: string
  if ('none' in s) return tr('Not available yet', 'Todavía no existe')
  if ('ui' in s) base = s.ui === 'exportar' ? tr('More › Export', 'Más › Exportar') : tr('More › Who is coding?', 'Más › ¿Quién codifica?')
  else if (s.nav.tab === 'analisis') {
    const view = s.nav.view ?? 'citas'
    base = `${TAB_LABEL.analisis} › ${ANALYSIS_VIEWS.find((v) => v.id === view)?.label ?? view}`
  } else if (s.nav.tab === 'resumen') base = tr('More › Project and copies', 'Más › Proyecto y copias')
  else base = TAB_LABEL[s.nav.tab]
  if (e.button && e.button !== e.here) base += tr(` › “${e.button}”`, ` › «${e.button}»`)
  if (e.inside) base += `, ${e.inside}`
  return base
}

const split = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
/** "co-occurrence" → "cooccurrence" */
const joined = (s: string) => split(s.replace(/-/g, ''))

/** Words of a name without accents or capitals; with a hyphen, the parts and also the joined word. */
const words = (s: string) => [...new Set([...split(s), ...joined(s)])]

/** Each searched word is the beginning of some word of the name ("codigo" matches "códigos"). */
function covers(needle: string[], hay: string[]): boolean {
  return needle.length > 0 && needle.every((w) => hay.some((h) => h.startsWith(w)))
}

/** How well the search matches an equivalent: 0 = exact ATLAS.ti name … 3 = name used here; null = no match. */
function score(e: Equivalence, q: string): number | null {
  const f = fold(q.trim()).replace(/\s+/g, ' ')
  if (!f) return null
  const variants = [split(q), joined(q)]
  const hit = (name: string) => variants.some((v) => covers(v, words(name)))
  if (fold(e.atlas) === f || e.aka.some((a) => fold(a) === f)) return 0
  if (hit(e.atlas)) return 1
  if (e.aka.some(hit)) return 2
  if (hit(e.here)) return 3
  return null
}

/**
 * Equivalents that match what was typed, from best to worst (and in table order if tied). Without accents or
 * capitals, by beginning of word. byHere: also count the name used here (not needed in ⌘K, because actions
 * and tabs are already found by their name).
 */
export function searchEquivalences(q: string, { byHere = true }: { byHere?: boolean } = {}): Equivalence[] {
  return EQUIVALENCES.map((e, i) => ({ e, i, s: score(e, q) }))
    .filter((x): x is { e: Equivalence; i: number; s: number } => x.s !== null && (byHere || x.s < 3))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.e)
}
