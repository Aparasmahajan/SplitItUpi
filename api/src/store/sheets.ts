import { ApiError } from "../errors";
import type { TableName, Tables } from "../types";
import type { Store } from "./store";

type Kind = "text" | "number" | "json";
type Cell = string | number | boolean | null;

const SCHEMA: { [K in TableName]: { tab: string; columns: Record<keyof Tables[K], Kind> } } = {
  users: {
    tab: "Users",
    columns: {
      id: "text", username: "text", name: "text", upiId: "text", phone: "text", email: "text",
      passwordHash: "text", passwordChangedAt: "text", createdAt: "text",
    },
  },
  groups: {
    tab: "Groups",
    columns: { id: "text", name: "text", description: "text", createdBy: "text", createdAt: "text" },
  },
  groupMembers: {
    tab: "GroupMembers",
    columns: { id: "text", groupId: "text", memberId: "text", createdAt: "text" },
  },
  expenses: {
    tab: "Expenses",
    columns: {
      id: "text", groupId: "text", date: "text", description: "text", amount: "number", category: "text",
      paidBy: "text", splitType: "text", participants: "json", createdAt: "text", updatedAt: "text",
    },
  },
  settlements: {
    tab: "Settlements",
    columns: {
      id: "text", groupId: "text", date: "text", fromMember: "text", toMember: "text", amount: "number",
      method: "text", reference: "text", createdAt: "text",
    },
  },
  spends: {
    tab: "Spends",
    columns: {
      id: "text", memberId: "text", date: "text", merchant: "text", amount: "number", method: "text",
      note: "text", items: "json", source: "text", createdAt: "text", updatedAt: "text",
    },
  },
  budgets: {
    tab: "Budgets",
    columns: { id: "text", memberId: "text", category: "text", limit: "number", updatedAt: "text" },
  },
};
const TABLES = Object.keys(SCHEMA) as TableName[];

/**
 * Rows are never physically removed. Deleting one shifts every row below it, and
 * another request that has just looked up a row number would then write over the
 * wrong record. A date in this column hides the row instead.
 */
const DELETED = "deletedAt";
const columnsOf = (table: TableName) => [...Object.keys(SCHEMA[table].columns), DELETED];

const letter = (index: number): string =>
  index < 26 ? String.fromCharCode(65 + index) : letter(Math.floor(index / 26) - 1) + letter(index % 26);

type Options = {
  sheetId: string;
  getToken: () => Promise<string>;
  fetch?: typeof fetch;
  retryAfterMs?: number[];
};

export class SheetsStore implements Store {
  readonly kind = "google-sheets";
  /** Header row of each tab. Columns are found by name, so they can be reordered in the sheet. */
  private headers = new Map<TableName, string[]>();
  private ready: Promise<void> | null = null;

  constructor(private options: Options) {}

  async read<T extends TableName>(...tables: T[]) {
    await this.prepare();
    const ranges = await this.getRanges(tables.map((t) => SCHEMA[t].tab));
    return Object.fromEntries(tables.map((t, i) => [t, this.decode(t, ranges[i]!)])) as {
      [K in T]: Tables[K][];
    };
  }

  async insert<T extends TableName>(table: T, rows: Tables[T][]) {
    if (rows.length === 0) return;
    await this.prepare();
    const range = encodeURIComponent(`${SCHEMA[table].tab}!A1`);
    // RAW, so text such as "=IMPORTXML(...)" is stored as text and never runs as a formula.
    await this.call(`/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      values: rows.map((row) => this.encode(table, row)),
    });
  }

  async update<T extends TableName>(table: T, row: Tables[T]) {
    const at = (await this.rowNumbers(table)).get(row.id);
    if (!at) throw new ApiError(404, "That record was deleted");
    await this.write([{ range: `${SCHEMA[table].tab}!A${at}`, values: [this.encode(table, row)] }]);
  }

  async remove(table: TableName, ids: string[]) {
    if (ids.length === 0) return;
    const rows = await this.rowNumbers(table);
    const column = letter(this.headers.get(table)!.indexOf(DELETED));
    const now = new Date().toISOString();
    const data = ids
      .filter((id) => rows.has(id))
      .map((id) => ({ range: `${SCHEMA[table].tab}!${column}${rows.get(id)}`, values: [[now]] }));
    if (data.length) await this.write(data);
  }

  /** Creates missing tabs and header cells, once per server instance. */
  private prepare(): Promise<void> {
    this.ready ??= this.setUp().catch((error) => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private async setUp() {
    const meta = await this.call<{ sheets?: { properties: { title: string } }[] }>(
      "?fields=sheets.properties.title",
    );
    const tabs = new Set(meta.sheets?.map((s) => s.properties.title));
    const missing = TABLES.filter((t) => !tabs.has(SCHEMA[t].tab));
    if (missing.length) {
      await this.call(":batchUpdate", {
        requests: missing.map((t) => ({
          addSheet: { properties: { title: SCHEMA[t].tab, gridProperties: { frozenRowCount: 1 } } },
        })),
      });
    }

    const rows = await this.getRanges(TABLES.map((t) => `${SCHEMA[t].tab}!1:1`));
    const writes: { range: string; values: Cell[][] }[] = [];
    TABLES.forEach((table, i) => {
      const found = (rows[i]![0] ?? []).map((c) => String(c ?? "").trim());
      const header = [...found, ...columnsOf(table).filter((c) => !found.includes(c))];
      this.headers.set(table, header);
      if (header.length > found.length) {
        writes.push({ range: `${SCHEMA[table].tab}!A1`, values: [header] });
      }
    });
    if (writes.length) await this.write(writes);
  }

  private async rowNumbers(table: TableName): Promise<Map<string, number>> {
    await this.prepare();
    const column = letter(this.headers.get(table)!.indexOf("id"));
    const [rows] = await this.getRanges([`${SCHEMA[table].tab}!${column}:${column}`]);
    return new Map(rows!.map((r, i) => [String(r[0] ?? ""), i + 1]));
  }

  private decode<T extends TableName>(table: T, [head = [], ...rows]: Cell[][]): Tables[T][] {
    // Use the header that came with the data, in case columns moved since set-up.
    const at = new Map(head.map((name, i) => [String(name ?? "").trim(), i]));
    const cell = (row: Cell[], name: string) => row[at.get(name) ?? -1] ?? "";
    return rows
      .filter((row) => cell(row, "id") !== "" && cell(row, DELETED) === "")
      .map((row) => {
        const record: Record<string, unknown> = {};
        for (const [name, kind] of Object.entries(SCHEMA[table].columns) as [string, Kind][]) {
          const value = cell(row, name);
          if (kind === "number") record[name] = Number(value) || 0;
          else if (kind === "json") record[name] = parseList(value);
          else record[name] = String(value);
        }
        return record as unknown as Tables[T];
      });
  }

  private encode<T extends TableName>(table: T, row: Tables[T]): Cell[] {
    const kinds = SCHEMA[table].columns as Record<string, Kind>;
    const record = row as unknown as Record<string, Cell>;
    return this.headers.get(table)!.map((name) => {
      const kind = kinds[name];
      if (!kind) return null; // null leaves a cell alone, so extra columns in the sheet survive
      return kind === "json" ? JSON.stringify(record[name]) : (record[name] ?? "");
    });
  }

  private async getRanges(ranges: string[]): Promise<Cell[][][]> {
    const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
    const result = await this.call<{ valueRanges?: { values?: Cell[][] }[] }>(
      `/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&${query}`,
    );
    return ranges.map((_, i) => result.valueRanges?.[i]?.values ?? []);
  }

  private write(data: { range: string; values: Cell[][] }[]) {
    return this.call("/values:batchUpdate", { valueInputOption: "RAW", data });
  }

  private async call<R = unknown>(path: string, body?: unknown): Promise<R> {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${this.options.sheetId}${path}`;
    const send = async () =>
      (this.options.fetch ?? fetch)(url, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: `Bearer ${await this.options.getToken()}`,
          "content-type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    let response = await send();
    // Google refuses the call outright when the per-minute quota is used up, so repeating it is safe.
    for (const wait of this.options.retryAfterMs ?? [1000, 3000]) {
      if (response.status !== 429) break;
      await new Promise((done) => setTimeout(done, wait));
      response = await send();
    }
    if (response.ok) return (await response.json()) as R;

    console.error("[sheets]", response.status, await response.text());
    if (response.status === 429) throw new ApiError(503, "Google Sheets is busy. Try again in a minute.");
    if (response.status === 403) {
      throw new ApiError(502, "The API can't open the Google Sheet. Share it with the service account as Editor.");
    }
    if (response.status === 404) throw new ApiError(502, "Google Sheet not found. Check GOOGLE_SHEETS_ID.");
    throw new ApiError(502, "Google Sheets returned an error. Try again.");
  }
}

function parseList(value: Cell): unknown[] {
  try {
    const parsed: unknown = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
