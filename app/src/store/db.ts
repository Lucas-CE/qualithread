// Minimal database interface. In the browser it is implemented by a worker with SQLite (OPFS);
// in the tests, by node:sqlite. That way the saving logic is tested without a browser.

export type Param = string | number | null | Uint8Array
export type Row = Record<string, unknown>

export interface Stmt {
  sql: string
  params?: Param[]
}

export interface Db {
  all(sql: string, params?: Param[]): Promise<Row[]>
  /** Runs all the statements in a single transaction: either all are saved, or none. */
  batch(stmts: Stmt[]): Promise<void>
  close(): Promise<void>
}
