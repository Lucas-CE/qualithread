import { describe, expect, it } from 'vitest'
import { isDocumentFile, isProjectFile } from '../qdpx/documents.ts'
import { sameScreen } from './nav.ts'

describe('browser history', () => {
  it('another document, tab or view is another step; another quote of the same document is not', () => {
    expect(sameScreen({ tab: 'documentos', sourceId: 'a' }, { tab: 'documentos', sourceId: 'a', selectionId: 'q' })).toBe(true)
    expect(sameScreen({ tab: 'documentos', sourceId: 'a' }, { tab: 'documentos', sourceId: 'b' })).toBe(false)
    expect(sameScreen({ tab: 'codigos', codeId: 'a' }, { tab: 'documentos', sourceId: 'a' })).toBe(false)
    expect(sameScreen({ tab: 'analisis', view: 'citas' }, { tab: 'analisis', view: 'informes' })).toBe(false)
  })
})

describe('files on the home screen', () => {
  it('tells interviews from projects by their extension', () => {
    expect(isDocumentFile('Interview 1.DOCX')).toBe(true)
    expect(isDocumentFile('audio.m4a')).toBe(true)
    expect(isDocumentFile('data.xlsx')).toBe(false)
    expect(isProjectFile('thesis.QDPX')).toBe(true)
    expect(isProjectFile('interview.docx')).toBe(false)
  })
})
