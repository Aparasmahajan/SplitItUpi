import { JWT } from "google-auth-library";
import { ApiError } from "../errors";
import { seed } from "../seed";
import { MemoryStore } from "./memory";
import { SheetsStore } from "./sheets";
import type { Store } from "./store";

function connect(): Store | null {
  const { GOOGLE_SHEETS_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY } = process.env;
  if (!GOOGLE_SHEETS_ID || !GOOGLE_SERVICE_ACCOUNT_EMAIL || !GOOGLE_PRIVATE_KEY) return null;
  const auth = new JWT({
    email: GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return new SheetsStore({
    sheetId: GOOGLE_SHEETS_ID,
    getToken: async () => {
      const result = await auth.getAccessToken().catch((error: unknown) => {
        console.error("[sheets] sign-in failed", error);
        return null;
      });
      if (!result?.token) {
        throw new ApiError(502, "Google sign-in failed. Check GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY.");
      }
      return result.token;
    },
  });
}

// On globalThis, so demo data survives hot reloads in `next dev`.
const shared = globalThis as { splititStore?: Promise<Store> };

export function getStore(): Promise<Store> {
  shared.splititStore ??= (async () => {
    const sheet = connect();
    if (sheet) return sheet;
    const memory = new MemoryStore();
    await seed(memory);
    return memory;
  })();
  return shared.splititStore;
}

/** For tests. */
export const setStore = (store: Store) => {
  shared.splititStore = Promise.resolve(store);
};
