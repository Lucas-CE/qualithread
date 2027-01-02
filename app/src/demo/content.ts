// What the example project says, once per language (content.en.ts and content.es.ts). Both must hold the same
// project: lists in the same order and passages with the same coding. Colors, regions and positions do not
// depend on the language, so they live in the builder (demoProject.ts).

/** A passage or region and the names of the codes on it. */
type Coded = [string, string[]]

export interface DemoContent {
  description: string
  /** Categories with their codes: [category, [code, description][]]. */
  codebook: [string, [string, string][]][]
  variables: string[]
  interviews: {
    name: string
    vars: Record<string, string>
    text: string
    /** Each one must appear exactly once in `text`. */
    quotes: Coded[]
  }[]
  /** Document groups: [name, variable, value the documents share]. */
  groups: [string, string, string][]
  /** [name, code it is linked to, text]. */
  memos: [string, string, string][]
  pdf: {
    name: string
    /** Text of the PDF exactly as pdfText() extracts it when a PDF is added (to search it and to name its regions). */
    text: string
    /** Named by hand, or after the text they cover (from `from` up to `to`), which is how the app names them. */
    regions: [{ name: string } | { from: string; to: string }, string[]][]
    /** Memo on the fourth region: [name, text]. */
    memo: [string, string]
  }
  /** The study: what is asked, what was believed before reading and what has been found so far. */
  study: {
    /** [question, date, why it changed]. */
    questions: [string, string, string?][]
    /** [text, date]. */
    belief: [string, string]
    subquestions: string[]
    /** Passages and notes are quotes of the interviews, by how they begin. */
    findings: {
      /** [claim, date], from the first to the current one. */
      claims: [string, string][]
      /** Place in `subquestions`. */
      answers: number
      support: string[]
      against: string[]
      explanation?: string[]
      /** [quote, paragraphs before it]. */
      placed?: [string, number][]
    }[]
    /** [quote, comment]. */
    notes: [string, string][]
    /** {{first}}: what the first finding used to say. */
    method: string
  }
  picture: {
    name: string
    /** [name, codes, comment]. */
    regions: [string, string[], string?][]
  }
  network: {
    name: string
    nodes: string[]
    /** [code, relation, code]. */
    links: [string, string, string][]
  }
}
