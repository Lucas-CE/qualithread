// Text of a new PDF, page by page, so it can be searched, coded and auto-coded like the rest.
import { loadPdfjs, PDF_OPTIONS } from './pdfjs.ts'

interface Item {
  str: string
  hasEOL?: boolean
}

export async function pdfText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  const pdfjs = await loadPdfjs()
  // pdf.js keeps the buffer: it is given a copy.
  const task = pdfjs.getDocument({ data: bytes.slice(), ...PDF_OPTIONS })
  const doc = await task.promise
  const pages: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const items = (await page.getTextContent()).items as Item[]
    pages.push(
      items
        .map((it) => it.str + (it.hasEOL ? '\n' : ''))
        .join('')
        .replace(/[ \t]+\n/g, '\n')
        .trim(),
    )
  }
  const n = doc.numPages
  await task.destroy()
  return { text: pages.filter(Boolean).join('\n\n'), pages: n }
}
