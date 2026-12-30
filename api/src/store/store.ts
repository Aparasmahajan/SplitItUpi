import type { TableName, Tables } from "../types";

export interface Store {
  readonly kind: "google-sheets" | "memory-demo";
  readonly url: string | null;
  read<T extends TableName>(...tables: T[]): Promise<{ [K in T]: Tables[K][] }>;
  insert<T extends TableName>(table: T, rows: Tables[T][]): Promise<void>;
  /** Replaces the row with the same id. */
  update<T extends TableName>(table: T, row: Tables[T]): Promise<void>;
  remove(table: TableName, ids: string[]): Promise<void>;
}
