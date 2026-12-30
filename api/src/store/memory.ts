import type { TableName, Tables } from "../types";
import type { Store } from "./store";

type Data = { [K in TableName]: Tables[K][] };

export class MemoryStore implements Store {
  readonly kind = "memory-demo";
  readonly url = null;
  private data: Data = {
    members: [],
    groups: [],
    groupMembers: [],
    expenses: [],
    settlements: [],
    spends: [],
    budgets: [],
  };

  async read<T extends TableName>(...tables: T[]) {
    return structuredClone(Object.fromEntries(tables.map((t) => [t, this.data[t]]))) as {
      [K in T]: Tables[K][];
    };
  }

  async insert<T extends TableName>(table: T, rows: Tables[T][]) {
    this.data[table].push(...structuredClone(rows));
  }

  async update<T extends TableName>(table: T, row: Tables[T]) {
    const rows = this.data[table] as Tables[T][];
    const index = rows.findIndex((r) => r.id === row.id);
    if (index >= 0) rows[index] = structuredClone(row);
  }

  async remove(table: TableName, ids: string[]) {
    const gone = new Set(ids);
    const rows = this.data[table] as { id: string }[];
    rows.splice(0, rows.length, ...rows.filter((r) => !gone.has(r.id)));
  }
}
