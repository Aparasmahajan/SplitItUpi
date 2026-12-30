import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { today } from "@/domain/dates";
import { dispatch } from "@/routes";
import { setStore } from "@/store";
import { MemoryStore } from "@/store/memory";
import { SheetsStore } from "@/store/sheets";
import { FakeSheets } from "./fakeSheets";

const KEY = "test-key";
let fake: FakeSheets;

async function call(method: string, path: string, body?: unknown, key = KEY) {
  const response = await dispatch(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "x-app-key": key },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const ok = async (method: string, path: string, body?: unknown) => {
  const r = await call(method, path, body);
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body;
};
const sheets = () => new SheetsStore({ sheetId: "sheet", getToken: async () => "t", fetch: fake.fetch });

beforeEach(() => {
  vi.stubEnv("SPLITIT_APP_KEY", KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake = new FakeSheets();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each([
  ["memory", () => new MemoryStore()],
  ["google sheets", () => sheets()],
])("full flow on %s", (_name, makeStore) => {
  let a: string, b: string, c: string, group: string;

  beforeEach(async () => {
    setStore(makeStore());
    a = (await ok("POST", "/members", { name: "Asha", upiId: "asha@okaxis", phone: "+91 98765 43210" })).id;
    b = (await ok("POST", "/members", { name: "Kabir" })).id;
    c = (await ok("POST", "/members", { name: "Meera" })).id;
    group = (await ok("POST", "/groups", { name: "Goa", memberIds: [a, b, c] })).id;
  });

  it("splits, settles and undoes", async () => {
    const expense = await ok("POST", `/groups/${group}/expenses`, {
      description: "Hotel dinner", amount: 100, paidBy: a, participants: [a, b, c].map((memberId) => ({ memberId })),
    });
    expect(expense).toMatchObject({ category: "Eating out", splitType: "EQUAL", date: today() });

    let bundle = await ok("GET", `/groups/${group}/bundle`);
    expect(bundle.balances).toEqual([
      { memberId: a, net: 66.66 }, { memberId: b, net: -33.33 }, { memberId: c, net: -33.33 },
    ]);
    expect(bundle.settleUps[0]).toMatchObject({ to: a, amount: 33.33 });
    expect(bundle.settleUps[0].upiLink).toContain("pa=asha@okaxis&pn=Asha&am=33.33");
    expect((await ok("GET", `/groups?memberId=${b}`))[0].myNet).toBe(-33.33);

    expect((await call("DELETE", `/groups/${group}/members/${b}`)).status).toBe(409);
    const paid = await ok("POST", `/groups/${group}/settlements`, { fromMember: b, toMember: a, amount: 33.33 });
    expect((await ok("GET", `/members/${b}/summary`)).owe).toBe(0);
    await ok("DELETE", `/settlements/${paid.id}`);
    expect((await ok("GET", `/members/${b}/summary`)).owe).toBe(33.33);

    await ok("PUT", `/expenses/${expense.id}`, {
      description: "Hotel dinner", amount: 90, paidBy: a, splitType: "SHARES",
      participants: [{ memberId: a, value: 1 }, { memberId: b, value: 2 }],
    });
    bundle = await ok("GET", `/groups/${group}/bundle`);
    expect(bundle.balances.map((x: any) => x.net)).toEqual([60, -60, 0]);
    await ok("DELETE", `/groups/${group}/members/${c}`);

    await ok("DELETE", `/groups/${group}`);
    expect(await ok("GET", "/groups")).toEqual([]);
    expect((await call("GET", `/expenses/${expense.id}`)).status).toBe(404);
  });

  it("tracks personal spending", async () => {
    const draft = {
      merchant: "DMart", source: "SLIP",
      items: [{ name: "Amul milk", amount: 60 }, { name: "Shampoo", amount: 210.5 }, { name: "Discount", amount: -10.5, category: "Groceries" }],
    };
    const checked = await ok("POST", `/members/${a}/spends/check`, draft);
    expect(checked.suggestions.map((s: any) => s.category).slice(0, 2)).toEqual(["Groceries", "Personal care"]);
    expect(checked.checks).toEqual([]);
    expect(await ok("GET", `/members/${a}/spends`)).toEqual([]); // checking saves nothing

    const spend = await ok("POST", `/members/${a}/spends`, draft);
    expect(spend.amount).toBe(260);
    expect((await ok("POST", `/members/${a}/spends/check`, draft)).checks[0].kind).toBe("DUPLICATE");
    expect((await ok("POST", `/members/${a}/spends/check`, { ...draft, id: spend.id })).checks).toEqual([]);

    await ok("POST", `/groups/${group}/expenses`, {
      description: "Dinner", amount: 300, paidBy: b, participants: [a, b, c].map((memberId) => ({ memberId })),
    });
    await ok("PUT", `/members/${a}/budgets`, { budgets: [{ category: "Groceries", limit: 40 }, { category: "Rent", limit: 0 }] });
    expect(await ok("GET", `/members/${a}/budgets`)).toEqual([{ category: "Groceries", limit: 40 }]);

    const board = await ok("GET", `/members/${a}/dashboard`);
    expect(board).toMatchObject({ total: 360, groupShare: 100, billCount: 1 });
    expect(board.categories.find((x: any) => x.category === "Groceries")).toMatchObject({ amount: 49.5, limit: 40 });
    expect(await ok("GET", `/members/${a}/group-shares`)).toMatchObject([{ groupName: "Goa", description: "Dinner", amount: 100 }]);
    expect((await ok("GET", `/members/${b}/dashboard`)).total).toBe(100); // Asha's bills are not Kabir's

    await ok("PUT", `/spends/${spend.id}`, { ...draft, items: [{ name: "Amul milk", amount: 70 }] });
    expect((await ok("GET", `/spends/${spend.id}`)).amount).toBe(70);
    await ok("DELETE", `/spends/${spend.id}`);
    expect((await ok("GET", `/members/${a}/dashboard`)).total).toBe(100);
  });

  it("explains bad input", async () => {
    const error = async (method: string, path: string, body?: unknown) => (await call(method, path, body)).body.error;
    expect(await error("POST", "/members", { name: " " })).toBe("Name is required");
    expect(await error("POST", "/members", { name: "X", upiId: "nope" })).toContain("UPI ID");
    expect(await error("POST", `/members/${a}/spends`, { items: [{ name: "x", amount: 5 }], date: "2026-02-31" })).toContain("real date");
    expect(await error("POST", `/members/${a}/spends`, { items: [{ name: "x", amount: 5 }, { name: "d", amount: -5 }] })).toContain("more than zero");
    expect(await error("POST", `/groups/${group}/expenses`, { description: "x", amount: 5, paidBy: "ghost", participants: [{ memberId: a }] })).toContain("must be in the group");
    expect(await error("DELETE", `/members/${a}`)).toContain("groups first");
    expect((await call("GET", "/nothing")).status).toBe(404);
    expect((await call("PUT", "/members")).status).toBe(405);
  });
});

describe("app key", () => {
  it("is required", async () => {
    setStore(sheets());
    expect((await call("GET", "/members", undefined, "wrong")).status).toBe(401);
    expect(fake.calls).toEqual([]);
  });
  it("can't be left unset once a real sheet is connected", async () => {
    vi.stubEnv("SPLITIT_APP_KEY", "");
    setStore(sheets());
    expect((await call("GET", "/members")).status).toBe(500);
    setStore(new MemoryStore());
    expect((await call("GET", "/members")).status).toBe(200);
  });
});

describe("the sheet itself", () => {
  it("survives reordered and extra columns, and keeps deleted rows in place", async () => {
    fake.tabs.set("Members", [["my notes", "name", "id"], ["vip", "Old friend", "m1"]]);
    setStore(sheets());
    expect((await ok("GET", "/members"))[0]).toMatchObject({ id: "m1", name: "Old friend", upiId: "" });
    const second = await ok("POST", "/members", { name: "=1+1" });
    await ok("PATCH", "/members/m1", { name: "Best friend" });
    await ok("DELETE", `/members/${second.id}`);

    const rows = fake.tabs.get("Members")!;
    expect(rows[1]!.slice(0, 3)).toEqual(["vip", "Best friend", "m1"]);
    expect(rows).toHaveLength(3);
    expect(await ok("GET", "/members")).toHaveLength(1);
  });
  it("sets up once, and tries again after a failure", async () => {
    setStore(sheets());
    fake.failWith = 429;
    expect(await call("GET", "/health")).toMatchObject({ status: 503, body: { error: expect.stringContaining("busy") } });
    fake.failWith = null;
    expect((await ok("GET", "/health")).storage).toBe("google-sheets");
    fake.calls = [];
    await ok("GET", "/members");
    expect(fake.calls).toEqual(["/values:batchGet"]);
  });
  it("seeds an empty sheet only", async () => {
    setStore(sheets());
    await ok("POST", "/admin/seed");
    expect((await call("POST", "/admin/seed")).status).toBe(409);
    const [first] = await ok("GET", "/members");
    expect((await ok("GET", `/members/${first.id}/dashboard`)).trend.every((t: any) => t.total > 0)).toBe(true);
  });
});
