import { timingSafeEqual } from "node:crypto";
import { ApiError, badRequest, notFound } from "./errors";
import { parseMonth } from "./input";
import { seed } from "./seed";
import * as groups from "./services/groups";
import * as people from "./services/people";
import * as spending from "./services/spending";
import { getStore } from "./store";
import type { Store } from "./store/store";

type Context = { store: Store; id: string; other: string; query: URLSearchParams; body: () => Promise<unknown> };
type Handler = (c: Context) => Promise<unknown>;

const created = async (value: Promise<unknown>) => Response.json(await value, { status: 201 });

/** ":id" and ":other" match one path segment each. */
const ROUTES: Record<string, Handler> = {
  "GET /health": async ({ store }) => {
    await store.read("members"); // proves the sheet is reachable
    return { status: "ok", storage: store.kind, sheetUrl: store.url };
  },
  "POST /admin/seed": async ({ store }) => {
    await seed(store);
    return { status: "ok" };
  },

  "GET /members": ({ store }) => people.listMembers(store),
  "POST /members": async ({ store, body }) => created(people.createMember(store, await body())),
  "GET /members/:id": ({ store, id }) => people.getMember(store, id),
  "PATCH /members/:id": async ({ store, id, body }) => people.updateMember(store, id, await body()),
  "DELETE /members/:id": ({ store, id }) => people.deleteMember(store, id),
  "GET /members/:id/summary": ({ store, id }) => people.memberSummary(store, id),

  "GET /members/:id/spends": ({ store, id, query }) =>
    spending.listSpends(store, id, query.has("month") ? parseMonth(query.get("month")) : null),
  "POST /members/:id/spends": async ({ store, id, body }) =>
    created(spending.createSpend(store, id, await body())),
  "POST /members/:id/spends/check": async ({ store, id, body }) =>
    spending.checkSpend(store, id, await body()),
  "GET /members/:id/dashboard": ({ store, id, query }) =>
    spending.getDashboard(store, id, parseMonth(query.get("month"))),
  "GET /members/:id/group-shares": ({ store, id, query }) =>
    spending.listGroupShares(store, id, parseMonth(query.get("month"))),
  "GET /members/:id/budgets": ({ store, id }) => spending.getBudgets(store, id),
  "PUT /members/:id/budgets": async ({ store, id, body }) => spending.setBudgets(store, id, await body()),
  "GET /spends/:id": ({ store, id }) => spending.getSpend(store, id),
  "PUT /spends/:id": async ({ store, id, body }) => spending.updateSpend(store, id, await body()),
  "DELETE /spends/:id": ({ store, id }) => spending.deleteSpend(store, id),

  "GET /groups": ({ store, query }) => groups.listGroups(store, query.get("memberId")),
  "POST /groups": async ({ store, body }) => created(groups.createGroup(store, await body())),
  "GET /groups/:id": ({ store, id }) => groups.getGroup(store, id),
  "PATCH /groups/:id": async ({ store, id, body }) => groups.updateGroup(store, id, await body()),
  "DELETE /groups/:id": ({ store, id }) => groups.deleteGroup(store, id),
  "GET /groups/:id/bundle": ({ store, id }) => groups.getBundle(store, id),
  "POST /groups/:id/members": async ({ store, id, body }) => groups.addGroupMembers(store, id, await body()),
  "DELETE /groups/:id/members/:other": ({ store, id, other }) => groups.removeGroupMember(store, id, other),
  "GET /groups/:id/expenses": ({ store, id }) => groups.listExpenses(store, id),
  "POST /groups/:id/expenses": async ({ store, id, body }) =>
    created(groups.createExpense(store, id, await body())),
  "GET /expenses/:id": ({ store, id }) => groups.getExpense(store, id),
  "PUT /expenses/:id": async ({ store, id, body }) => groups.updateExpense(store, id, await body()),
  "DELETE /expenses/:id": ({ store, id }) => groups.deleteExpense(store, id),
  "GET /groups/:id/settlements": ({ store, id }) => groups.listSettlements(store, id),
  "POST /groups/:id/settlements": async ({ store, id, body }) =>
    created(groups.createSettlement(store, id, await body())),
  "DELETE /settlements/:id": ({ store, id }) => groups.deleteSettlement(store, id),
};

const TABLE = Object.entries(ROUTES).map(([key, handler]) => {
  const [method, path] = key.split(" ") as [string, string];
  return { method, pattern: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), handler };
});

function checkKey(request: Request, store: Store) {
  const expected = process.env.SPLITIT_APP_KEY;
  if (!expected) {
    if (store.kind === "memory-demo") return; // demo data only
    throw new ApiError(500, "Set SPLITIT_APP_KEY on the server before connecting a Google Sheet");
  }
  const given = Buffer.from(request.headers.get("x-app-key") ?? "");
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    throw new ApiError(401, "Wrong or missing app key");
  }
}

export async function dispatch(request: Request): Promise<Response> {
  try {
    const store = await getStore();
    checkKey(request, store);

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, "").replace(/\/$/, "");
    const matches = TABLE.filter((r) => r.pattern.test(path));
    if (matches.length === 0) throw notFound("Endpoint");
    const route = matches.find((r) => r.method === request.method);
    if (!route) throw new ApiError(405, "Method not allowed");

    const params = route.pattern.exec(path)?.groups ?? {};
    const result = await route.handler({
      store,
      id: params.id ?? "",
      other: params.other ?? "",
      query: url.searchParams,
      body: () =>
        request.json().catch(() => {
          throw badRequest("The request body must be JSON");
        }),
    });
    if (result instanceof Response) return result;
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
  } catch (error) {
    if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Something went wrong on the server" }, { status: 500 });
  }
}
