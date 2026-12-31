import Constants from "expo-constants";

function baseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  // In development the API runs on the same computer as `expo start`.
  const host = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
  return `http://${host}:3000/api`;
}

let token: string | null = null;
let onSignedOut = () => {};
/** Called by the session provider. `signedOut` runs when the server no longer accepts the login. */
export function setToken(next: string | null, signedOut: () => void) {
  token = next;
  onSignedOut = signedOut;
}

export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  let response: Response;
  try {
    response = await fetch(baseUrl() + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 401 && token) onSignedOut();
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || data === null) throw new Error(data?.error ?? "The server sent an unexpected answer.");
  return data;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong");
