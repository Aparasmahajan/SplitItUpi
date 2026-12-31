type Cell = string | number | boolean | null;

/** Just enough of the Sheets v4 REST API to run the real store against. */
export class FakeSheets {
  tabs = new Map<string, Cell[][]>([["Sheet1", []]]);
  calls: string[] = [];
  failWith: number | null = null;

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = decodeURIComponent(url.pathname.replace(/^\/v4\/spreadsheets\/[^/:]+/, ""));
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    this.calls.push(path);
    if (this.failWith) return new Response("nope", { status: this.failWith });
    return Response.json(this.handle(path, url.searchParams, body));
  };

  private handle(path: string, query: URLSearchParams, body: any): unknown {
    if (path === "") return { sheets: [...this.tabs.keys()].map((title) => ({ properties: { title } })) };
    if (path === ":batchUpdate") {
      for (const r of body.requests) this.tabs.set(r.addSheet.properties.title, []);
      return {};
    }
    if (path === "/values:batchGet") {
      return { valueRanges: query.getAll("ranges").map((r) => ({ values: this.get(r) })) };
    }
    if (path === "/values:batchUpdate") {
      for (const { range, values } of body.data) this.put(range, values);
      return {};
    }
    const append = /^\/values\/(\w+)!A1:append$/.exec(path);
    if (append) {
      const tab = this.tab(append[1]!);
      this.put(`${append[1]}!A${tab.length + 1}`, body.values);
      return {};
    }
    throw new Error(`Unhandled ${path}`);
  }

  private tab(name: string) {
    const tab = this.tabs.get(name);
    if (!tab) throw new Error(`No tab ${name}`);
    return tab;
  }

  private get(range: string): Cell[][] {
    const [name, cells] = range.split("!") as [string, string | undefined];
    const tab = this.tab(name).map((r) => r.map((c) => c ?? ""));
    if (!cells) return tab;
    if (cells === "1:1") return tab.slice(0, 1);
    const column = cells.split(":")[0]!.charCodeAt(0) - 65;
    return tab.map((r) => [r[column] ?? ""]);
  }

  private put(range: string, values: Cell[][]) {
    const [, name, letter, row] = /^(\w+)!([A-Z])(\d+)$/.exec(range)!;
    const tab = this.tab(name!);
    values.forEach((line, i) => {
      const target = (tab[Number(row) - 1 + i] ??= []);
      line.forEach((value, j) => {
        if (value !== null) target[letter!.charCodeAt(0) - 65 + j] = value;
      });
    });
  }
}
