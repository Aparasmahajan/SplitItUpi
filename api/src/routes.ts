import { requireUser } from "./auth";
import { ApiError, badRequest, notFound } from "./errors";
import { parseMonth } from "./input";
import * as accounts from "./services/accounts";
import * as groups from "./services/groups";
import * as settling from "./services/settling";
import * as spending from "./services/spending";
import { getStore } from "./store";
import { RequestStore } from "./store/snapshot";
import type { Store } from "./store/store";
import type { User } from "./types";

type Public = {
  store: Store; id: string; other: string; query: URLSearchParams; ip: string; body: () => Promise<unknown>;
};
type Private = Public & { me: User };

const created = async (value: Promise<unknown>) => Response.json(await value, { status: 201 });
const month = (query: URLSearchParams) => parseMonth(query.get("month"));

/** The only endpoints that work without logging in. */
const PUBLIC: Record<string, (c: Public) => Promise<unknown>> = {
  "GET /health": async ({ store }) => {
    await store.read("users"); // proves the sheet is reachable
    return { status: "ok", storage: store.kind };
  },
  "POST /auth/signup": async ({ store, ip, body }) => created(accounts.signUp(store, await body(), ip)),
  "POST /auth/login": async ({ store, ip, body }) => accounts.logIn(store, await body(), ip),
};

/** ":id" and ":other" match one path segment each. */
const PRIVATE: Record<string, (c: Private) => Promise<unknown>> = {
  "GET /me": async ({ me }) => accounts.profileOf(me),
  "PATCH /me": async ({ store, me, body }) => accounts.updateProfile(store, me, await body()),
  "PUT /me/password": async ({ store, me, body }) => accounts.changePassword(store, me, await body()),
  "POST /me/close": async ({ store, me, body }) => accounts.closeAccount(store, me, await body()),
  "GET /users": ({ store, me, query }) => accounts.searchUsers(store, me, query.get("search") ?? ""),

  "GET /me/balances": ({ store, me }) => settling.listBalances(store, me),
  "GET /me/balances/:id": ({ store, me, id }) => settling.getBalance(store, me, id),
  "POST /me/balances/:id/settle": async ({ store, me, id, body }) =>
    settling.settleWith(store, me, id, await body()),

  "GET /me/spends": ({ store, me, query }) => spending.listSpends(store, me, query.has("month") ? month(query) : null),
  "POST /me/spends": async ({ store, me, body }) => created(spending.createSpend(store, me, await body())),
  "POST /me/spends/check": async ({ store, me, body }) => spending.checkSpend(store, me, await body()),
  "GET /me/dashboard": ({ store, me, query }) => spending.getDashboard(store, me, month(query)),
  "GET /me/group-shares": ({ store, me, query }) => spending.listGroupShares(store, me, month(query)),
  "GET /me/budgets": ({ store, me }) => spending.getBudgets(store, me),
  "PUT /me/budgets": async ({ store, me, body }) => spending.setBudgets(store, me, await body()),
  "GET /spends/:id": ({ store, me, id }) => spending.getSpend(store, me, id),
  "PUT /spends/:id": async ({ store, me, id, body }) => spending.updateSpend(store, me, id, await body()),
  "DELETE /spends/:id": ({ store, me, id }) => spending.deleteSpend(store, me, id),

  "GET /groups": ({ store, me }) => groups.listGroups(store, me),
  "POST /groups": async ({ store, me, body }) => created(groups.createGroup(store, me, await body())),
  "GET /groups/:id": ({ store, me, id }) => groups.getGroup(store, me, id),
  "PATCH /groups/:id": async ({ store, me, id, body }) => groups.updateGroup(store, me, id, await body()),
  "DELETE /groups/:id": ({ store, me, id }) => groups.deleteGroup(store, me, id),
  "GET /groups/:id/bundle": ({ store, me, id }) => groups.getBundle(store, me, id),
  "POST /groups/:id/members": async ({ store, me, id, body }) => groups.addGroupMembers(store, me, id, await body()),
  "DELETE /groups/:id/members/:other": ({ store, me, id, other }) => groups.removeGroupMember(store, me, id, other),
  "GET /groups/:id/expenses": ({ store, me, id }) => groups.listExpenses(store, me, id),
  "POST /groups/:id/expenses": async ({ store, me, id, body }) =>
    created(groups.createExpense(store, me, id, await body())),
  "GET /expenses/:id": ({ store, me, id }) => groups.getExpense(store, me, id),
  "PUT /expenses/:id": async ({ store, me, id, body }) => groups.updateExpense(store, me, id, await body()),
  "DELETE /expenses/:id": ({ store, me, id }) => groups.deleteExpense(store, me, id),
  "GET /groups/:id/settlements": ({ store, me, id }) => groups.listSettlements(store, me, id),
  "POST /groups/:id/settlements": async ({ store, me, id, body }) =>
    created(groups.createSettlement(store, me, id, await body())),
  "DELETE /settlements/:id": ({ store, me, id }) => groups.deleteSettlement(store, me, id),
};

const compile = <H>(routes: Record<string, H>) =>
  Object.entries(routes).map(([key, handler]) => {
    const [method, path] = key.split(" ") as [string, string];
    return { method, pattern: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), handler };
  });
const publicRoutes = compile(PUBLIC);
const privateRoutes = compile(PRIVATE);

export async function dispatch(request: Request): Promise<Response> {
  try {
    const store = new RequestStore(await getStore());
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, "").replace(/\/$/, "");
    const find = <R extends { method: string; pattern: RegExp }>(routes: R[]) =>
      routes.find((r) => r.method === request.method && r.pattern.test(path));
    const context = (pattern: RegExp): Public => {
      const params = pattern.exec(path)?.groups ?? {};
      return {
        store,
        id: params.id ?? "",
        other: params.other ?? "",
        query: url.searchParams,
        ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local",
        body: () =>
          request.json().catch(() => {
            throw badRequest("The request body must be JSON");
          }),
      };
    };

    const open = find(publicRoutes);
    let result: unknown;
    if (open) {
      result = await open.handler(context(open.pattern));
    } else {
      const me = await requireUser(store, request.headers.get("authorization"));
      const route = find(privateRoutes);
      if (!route) {
        const known = [...publicRoutes, ...privateRoutes].some((r) => r.pattern.test(path));
        throw known ? new ApiError(405, "Method not allowed") : notFound("Endpoint");
      }
      result = await route.handler({ ...context(route.pattern), me });
    }
    if (result instanceof Response) return result;
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
  } catch (error) {
    if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Something went wrong on the server" }, { status: 500 });
  }
}
