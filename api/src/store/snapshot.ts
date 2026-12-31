import type { TableName, Tables } from "../types";
import type { Store } from "./store";

const ALL: TableName[] = ["users", "groups", "groupMembers", "expenses", "settlements", "spends", "budgets"];

/**
 * Wraps the store for a single request. Google allows about 60 reads a minute, so
 * every table is fetched in one read and reused until this request writes something.
 */
export class RequestStore implements Store {
  readonly kind: Store["kind"];
  private snapshot: ReturnType<Store["read"]> | null = null;

  constructor(private base: Store) {
    this.kind = base.kind;
  }

  async read<T extends TableName>(...tables: T[]) {
    this.snapshot ??= this.base.read(...ALL);
    const all = (await this.snapshot) as { [K in TableName]: Tables[K][] };
    return Object.fromEntries(tables.map((t) => [t, [...all[t]]])) as unknown as { [K in T]: Tables[K][] };
  }
  async insert<T extends TableName>(table: T, rows: Tables[T][]) {
    this.snapshot = null;
    await this.base.insert(table, rows);
  }
  async update<T extends TableName>(table: T, row: Tables[T]) {
    this.snapshot = null;
    await this.base.update(table, row);
  }
  async remove(table: TableName, ids: string[]) {
    this.snapshot = null;
    await this.base.remove(table, ids);
  }
}
