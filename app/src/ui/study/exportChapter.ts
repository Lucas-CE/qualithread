import { chapterDoc } from '../../analysis/chapter.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadDocx } from '../download.ts'

/** Downloads the chapter as it is in Write. */
export const exportChapter = (p: Project) => downloadDocx(chapterDoc(p), `${p.name.replace(/[\\/:*?"<>|…]+/g, ' ').trim() || 'Qualithread'}.docx`, p.name)
