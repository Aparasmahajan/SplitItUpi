import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { today } from "@/domain/dates";
import { dispatch } from "@/routes";
import { DEMO_PASSWORD, seed } from "@/seed";
import { setStore } from "@/store";
import { MemoryStore } from "@/store/memory";
import { SheetsStore } from "@/store/sheets";
import { FakeSheets } from "./fakeSheets";

let fake: FakeSheets;
let ip = 0;

async function call(method: string, path: string, body?: unknown, token?: string) {
  const response = await dispatch(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "x-forwarded-for": `10.0.0.${ip}`, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await response.text();
  expect(text).not.toMatch(/passwordHash|scrypt/); // on every single response
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

type Session = Awaited<ReturnType<typeof join>>;
/** Signs someone up and returns helpers that act as them. */
async function join(username: string, extra: object = {}) {
  const r = await call("POST", "/auth/signup", { username, password: "correct horse", name: username.toUpperCase(), ...extra });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const raw = (method: string, path: string, body?: unknown) => call(method, path, body, r.body.token);
  const ok = async (method: string, path: string, body?: unknown) => {
    const x = await raw(method, path, body);
    expect(x.status, `${method} ${path} ${JSON.stringify(x.body)}`).toBeLessThan(300);
    return x.body;
  };
  return { id: r.body.user.id as string, token: r.body.token as string, raw, ok };
}
const sheets = () =>
  new SheetsStore({ sheetId: "sheet", getToken: async () => "t", fetch: fake.fetch, retryAfterMs: [0, 0] });
const equally = (...people: Session[]) => people.map((p) => ({ memberId: p.id }));

beforeEach(() => {
  ip++;
  vi.stubEnv("AUTH_SECRET", "x".repeat(32));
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
])("on %s", (kind, makeStore) => {
  let asha: Session, kabir: Session, meera: Session;
  const name = (n: string) => `${n}.${kind[0]}${ip}`;

  beforeEach(async () => {
    setStore(makeStore());
    asha = await join(name("asha"), { upiId: "asha@okaxis" });
    kabir = await join(name("kabir"), { upiId: "kabir@ybl" });
    meera = await join(name("meera"));
  });

  it("logs in, and finds other people by username or name", async () => {
    expect((await call("POST", "/auth/login", { username: name("ASHA"), password: "correct horse" })).body.user.id).toBe(asha.id);
    expect((await call("POST", "/auth/login", { username: name("asha"), password: "wrong" })).body.error).toBe("Wrong username or password");
    expect((await call("POST", "/auth/signup", { username: name("Asha"), password: "correct horse", name: "X" })).status).toBe(409);

    expect(await asha.ok("GET", "/users?search=@kab")).toEqual([{ id: kabir.id, username: name("kabir"), name: name("KABIR").toUpperCase() }]);
    expect(await asha.ok("GET", "/users?search=k")).toEqual([]);
    expect(await asha.ok("GET", "/users?search=asha")).toEqual([]); // not yourself
  });

  it("keeps each person's own expenses private", async () => {
    const bill = await asha.ok("POST", "/me/spends", { merchant: "DMart", items: [{ name: "Milk", amount: 60 }, { name: "Shampoo", amount: 200 }] });
    await kabir.ok("POST", "/me/spends", { items: [{ name: "Petrol", amount: 500 }] });
    expect((await asha.ok("GET", "/me/dashboard")).total).toBe(260);
    expect((await kabir.ok("GET", "/me/dashboard")).total).toBe(500);
    expect((await kabir.ok("GET", "/me/spends")).map((s: any) => s.amount)).toEqual([500]);

    for (const [method, body] of [["GET"], ["PUT", { items: [{ name: "x", amount: 1 }] }], ["DELETE"]] as const) {
      expect((await kabir.raw(method, `/spends/${bill.id}`, body)).status).toBe(404);
    }
    expect((await asha.ok("GET", `/spends/${bill.id}`)).items[1].category).toBe("Personal care");
    await asha.ok("PUT", `/spends/${bill.id}`, { items: [{ name: "Milk", amount: 70 }] });
    expect((await asha.ok("GET", "/me/spends"))[0].amount).toBe(70);

    await asha.ok("PUT", "/me/budgets", { budgets: [{ category: "Groceries", limit: 40 }] });
    expect(await kabir.ok("GET", "/me/budgets")).toEqual([]);
    expect((await asha.ok("POST", "/me/spends/check", { items: [{ name: "Milk", amount: 70 }] })).checks[0].kind).toBe("DUPLICATE");
    expect((await kabir.ok("POST", "/me/spends/check", { items: [{ name: "Milk", amount: 70 }] })).checks).toEqual([]);
  });

  it("keeps groups private to their members", async () => {
    const group = await asha.ok("POST", "/groups", { name: "Flat", memberIds: [kabir.id] });
    const expense = await kabir.ok("POST", `/groups/${group.id}/expenses`, { description: "Dinner", amount: 100, paidBy: kabir.id, participants: equally(asha, kabir) });
    const payment = await asha.ok("POST", `/groups/${group.id}/settlements`, { fromMember: asha.id, toMember: kabir.id, amount: 10 });

    expect(await meera.ok("GET", "/groups")).toEqual([]);
    for (const [method, path, body] of [
      ["GET", `/groups/${group.id}`], ["GET", `/groups/${group.id}/bundle`], ["PATCH", `/groups/${group.id}`, { name: "Mine" }],
      ["DELETE", `/groups/${group.id}`], ["POST", `/groups/${group.id}/members`, { memberIds: [meera.id] }],
      ["DELETE", `/groups/${group.id}/members/${asha.id}`], ["GET", `/groups/${group.id}/expenses`],
      ["POST", `/groups/${group.id}/expenses`, { description: "x", amount: 1, paidBy: meera.id, participants: equally(meera) }],
      ["GET", `/expenses/${expense.id}`], ["DELETE", `/expenses/${expense.id}`],
      ["PUT", `/expenses/${expense.id}`, { description: "x", amount: 1, paidBy: meera.id, participants: equally(meera) }],
      ["GET", `/groups/${group.id}/settlements`], ["DELETE", `/settlements/${payment.id}`],
      ["POST", `/groups/${group.id}/settlements`, { fromMember: asha.id, toMember: meera.id, amount: 1 }],
    ] as const) {
      expect((await meera.raw(method, path, body)).status, `${method} ${path}`).toBe(404);
    }

    expect((await kabir.raw("DELETE", `/groups/${group.id}`)).status).toBe(403); // not the creator
    await kabir.ok("POST", `/groups/${group.id}/members`, { memberIds: [meera.id] });
    const seen = await meera.ok("GET", `/groups/${group.id}/bundle`);
    expect(seen.members.find((m: any) => m.id === asha.id)).toEqual({ id: asha.id, username: name("asha"), name: name("ASHA").toUpperCase(), upiId: "asha@okaxis" });
    expect((await meera.raw("DELETE", `/settlements/${payment.id}`)).status).toBe(403); // not part of it
    await asha.ok("DELETE", `/settlements/${payment.id}`);
    await asha.ok("DELETE", `/groups/${group.id}`);
    expect(await kabir.ok("GET", "/groups")).toEqual([]);
  });

  it("tracks several people and groups at once, then settles one person in one go", async () => {
    const flat = (await asha.ok("POST", "/groups", { name: "Flat", memberIds: [kabir.id, meera.id] })).id;
    const goa = (await kabir.ok("POST", "/groups", { name: "Goa", memberIds: [asha.id] })).id;
    // All at the same time, from different people.
    await Promise.all([
      asha.ok("POST", `/groups/${flat}/expenses`, { description: "Electricity bill", amount: 900, paidBy: asha.id, participants: equally(asha, kabir, meera) }),
      kabir.ok("POST", `/groups/${goa}/expenses`, { description: "Cab", amount: 200, paidBy: kabir.id, participants: equally(asha, kabir) }),
      meera.ok("POST", "/me/spends", { items: [{ name: "Chai", amount: 20 }] }),
    ]);

    const balances = await asha.ok("GET", "/me/balances");
    expect(balances).toMatchObject({ owed: 500, owe: 0 });
    expect(balances.people.map((p: any) => [p.id, p.net])).toEqual([[meera.id, 300], [kabir.id, 200]]);

    const mine = await kabir.ok("GET", `/me/balances/${asha.id}`);
    expect(mine).toMatchObject({ net: -200, upiId: "asha@okaxis" });
    expect(mine.groups.map((g: any) => [g.name, g.net]).sort()).toEqual([["Flat", -300], ["Goa", 100]]);
    expect(mine.upiLink).toContain("pa=asha@okaxis&pn=");
    expect(mine.upiLink).toContain("am=200.00");

    expect((await kabir.raw("POST", `/me/balances/${asha.id}/settle`, { amount: 150 })).status).toBe(409);
    expect((await kabir.ok("POST", `/me/balances/${asha.id}/settle`, { amount: 200, reference: "UTR1" })).net).toBe(0);
    expect((await kabir.raw("POST", `/me/balances/${asha.id}/settle`, { amount: 200 })).status).toBe(409); // tapped twice

    expect(await asha.ok("GET", "/me/balances")).toMatchObject({ owed: 300, owe: 0 }); // Meera still owes
    expect((await asha.ok("GET", `/groups/${goa}/bundle`)).balances.every((b: any) => b.net === 0)).toBe(true);
    expect((await kabir.raw("GET", `/me/balances/${kabir.id}`)).status).toBe(404);
  });

  it("splits, edits and removes people who are settled", async () => {
    const group = (await asha.ok("POST", "/groups", { name: "Trip", memberIds: [kabir.id, meera.id] })).id;
    const expense = await asha.ok("POST", `/groups/${group}/expenses`, { description: "Hotel dinner", amount: 100, paidBy: asha.id, participants: equally(asha, kabir, meera) });
    expect(expense).toMatchObject({ category: "Eating out", date: today() });
    expect((await asha.ok("GET", `/groups/${group}/bundle`)).balances.map((b: any) => b.net)).toEqual([66.66, -33.33, -33.33]);
    expect((await kabir.ok("GET", "/me/group-shares"))[0]).toMatchObject({ groupName: "Trip", amount: 33.33 });
    expect((await asha.raw("DELETE", `/groups/${group}/members/${kabir.id}`)).status).toBe(409);

    await meera.ok("PUT", `/expenses/${expense.id}`, { description: "Hotel dinner", amount: 90, paidBy: asha.id, splitType: "SHARES", participants: [{ memberId: asha.id, value: 1 }, { memberId: kabir.id, value: 2 }] });
    await meera.ok("DELETE", `/groups/${group}/members/${meera.id}`); // leaves
    expect(await meera.ok("GET", "/groups")).toEqual([]);
    expect((await asha.ok("GET", `/groups/${group}/bundle`)).balances.map((b: any) => b.net)).toEqual([60, -60]);
  });

  it("logs other phones out after a password change, and closes accounts", async () => {
    expect((await asha.raw("PUT", "/me/password", { currentPassword: "nope", newPassword: "another one" })).status).toBe(400);
    await new Promise((done) => setTimeout(done, 5));
    const { token } = await asha.ok("PUT", "/me/password", { currentPassword: "correct horse", newPassword: "another one" });
    expect((await asha.raw("GET", "/me")).status).toBe(401);
    expect((await call("GET", "/me", undefined, token)).status).toBe(200);

    const group = (await kabir.ok("POST", "/groups", { name: "Flat", memberIds: [meera.id] })).id;
    await kabir.ok("POST", `/groups/${group}/expenses`, { description: "x", amount: 10, paidBy: kabir.id, participants: equally(kabir, meera) });
    expect((await meera.raw("POST", "/me/close", { password: "correct horse" })).body.error).toContain("Settle up");
    await meera.ok("POST", `/me/balances/${kabir.id}/settle`, { amount: 5 });
    await meera.ok("POST", "/me/close", { password: "correct horse" });
    expect((await meera.raw("GET", "/me")).status).toBe(401);
    expect((await kabir.ok("GET", `/groups/${group}/bundle`)).members).toHaveLength(1);
  });

  it("explains bad input", async () => {
    const error = async (method: string, path: string, body?: unknown) => (await asha.raw(method, path, body)).body.error;
    const group = (await asha.ok("POST", "/groups", { name: "Solo" })).id;
    expect((await call("POST", "/auth/signup", { username: "a b", password: "long enough", name: "A" })).body.error).toContain("3 to 20");
    expect((await call("POST", "/auth/signup", { username: "abc", password: "short", name: "A" })).body.error).toContain("8 characters");
    expect(await error("PATCH", "/me", { upiId: "nope" })).toContain("UPI ID");
    expect(await error("POST", "/me/spends", { items: [{ name: "x", amount: 5 }], date: "2026-02-31" })).toContain("real date");
    expect(await error("POST", "/me/spends", { items: [{ name: "x", amount: 5 }, { name: "d", amount: -5 }] })).toContain("more than zero");
    expect(await error("POST", `/groups/${group}/expenses`, { description: "x", amount: 5, paidBy: kabir.id, participants: equally(asha) })).toContain("must be in the group");
    expect(await error("POST", "/groups", { name: "Ghosts", memberIds: ["nobody"] })).toBe("Person not found");
    expect((await asha.raw("GET", "/nothing")).status).toBe(404);
    expect((await asha.raw("PUT", "/users")).status).toBe(405);
  });
});

describe("logins", () => {
  it("are needed for everything except health, sign-up and login", async () => {
    setStore(new MemoryStore());
    const asha = await join("asha");
    const [id, issued, signature] = asha.token.split(".") as [string, string, string];
    for (const token of [undefined, "x", `${id}.${issued}.`, `${id}.${Number(issued) + 1}.${signature}`, `other.${issued}.${signature}`]) {
      expect((await call("GET", "/me", undefined, token)).status).toBe(401);
    }
    vi.useFakeTimers({ now: Date.now() + 91 * 86_400_000, toFake: ["Date"] });
    expect((await asha.raw("GET", "/me")).status).toBe(401);
    vi.useRealTimers();
    expect((await call("GET", "/health")).body).toEqual({ status: "ok", storage: "memory-demo" });
  });
  it("stop after too many wrong passwords", async () => {
    setStore(new MemoryStore());
    await join("victim");
    const guess = () => call("POST", "/auth/login", { username: "victim", password: "guess" });
    for (let i = 0; i < 10; i++) expect((await guess()).status).toBe(400);
    expect((await guess()).status).toBe(429);
  });
  it("can't run on a real sheet without a strong secret", async () => {
    vi.stubEnv("AUTH_SECRET", "short");
    setStore(sheets());
    expect((await call("GET", "/me", undefined, "a.1.b")).body.error).toContain("AUTH_SECRET");
  });
  it("work for the demo users", async () => {
    const store = new MemoryStore();
    await seed(store);
    setStore(store);
    const { body } = await call("POST", "/auth/login", { username: "asha", password: DEMO_PASSWORD });
    const board = (await call("GET", "/me/dashboard", undefined, body.token)).body;
    expect(board.trend.every((t: any) => t.total > 0)).toBe(true);
  });
});

describe("the sheet itself", () => {
  it("survives reordered and extra columns, and keeps deleted rows in place", async () => {
    fake.tabs.set("Groups", [["my notes", "name", "id"], ["vip", "Old group", "g1"]]);
    setStore(sheets());
    const asha = await join("asha", { name: "=1+1" });
    fake.tabs.get("GroupMembers")!.push(["m1", "g1", asha.id]);
    await asha.ok("PATCH", "/groups/g1", { name: "New name" });
    const rows = fake.tabs.get("Groups")!;
    expect(rows[1]!.slice(0, 3)).toEqual(["vip", "New name", "g1"]);
    const second = await asha.ok("POST", "/groups", { name: "Second" });
    await asha.ok("DELETE", `/groups/${second.id}`);
    expect(rows).toHaveLength(3);
    expect(await asha.ok("GET", "/groups")).toHaveLength(1);
    expect(fake.tabs.get("Users")![1]).toContain("=1+1");
  });
  it("reads once per request, retries when Google is busy, and recovers", async () => {
    setStore(sheets());
    fake.failWith = 429;
    expect(await call("GET", "/health")).toMatchObject({ status: 503, body: { error: expect.stringContaining("busy") } });
    expect(fake.calls).toHaveLength(3);
    fake.failWith = null;
    const asha = await join("asha");
    for (const path of ["/me", "/me/dashboard", "/me/balances", "/groups"]) {
      fake.calls = [];
      await asha.ok("GET", path);
      expect(fake.calls, path).toEqual(["/values:batchGet"]);
    }
  });
});
