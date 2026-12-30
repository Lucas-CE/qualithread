// Download a file generated in the browser (it does not go through any server).

import { csv, docx, xlsx, type Block, type Cell, type Sheet } from '../analysis/office.ts'

export const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv;charset=utf-8',
  zip: 'application/zip',
  xml: 'application/xml',
  txt: 'text/plain;charset=utf-8',
}

export function download(data: Uint8Array | string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function downloadDocx(blocks: Block[], fileName: string, title?: string) {
  download(await docx(blocks, title), fileName, MIME.docx)
}

export async function downloadXlsx(sheets: Sheet[], fileName: string) {
  download(await xlsx(sheets), fileName, MIME.xlsx)
}

export function downloadCsv(rows: Cell[][], fileName: string) {
  download(csv(rows), fileName, MIME.csv)
}
