// Loads pdf.js only when a PDF is opened (it weighs ~1 MB) and tells it where its worker and its assets are.
import type * as Pdfjs from 'pdfjs-dist'
import { tr } from '../../i18n.ts'

let loading: Promise<typeof Pdfjs> | undefined

export function loadPdfjs(): Promise<typeof Pdfjs> {
  loading ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default
    return lib
  })
  return loading
}

// Served by the pdfjsAssets plugin in vite.config.ts.
const base = `${import.meta.env.BASE_URL}pdfjs/`
export const PDF_OPTIONS = {
  cMapUrl: `${base}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${base}standard_fonts/`,
  wasmUrl: `${base}wasm/`,
  iccUrl: `${base}iccs/`,
}

/** Readable message for pdf.js errors when opening a file. */
export function pdfErrorMessage(e: unknown): string {
  const name = (e as { name?: string })?.name
  if (name === 'PasswordException') return tr("The PDF is password protected, so it can't be shown here.", 'El PDF está protegido con contraseña, así que no se puede mostrar aquí.')
  if (name === 'InvalidPDFException') return tr('The file is not a valid PDF or is damaged.', 'El archivo no es un PDF válido o está dañado.')
  return tr(`The PDF could not be opened (${(e as Error)?.message ?? String(e)}).`, `No se pudo abrir el PDF (${(e as Error)?.message ?? String(e)}).`)
}
