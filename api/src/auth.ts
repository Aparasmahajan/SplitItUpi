import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { ApiError } from "./errors";
import type { Store } from "./store/store";
import type { User } from "./types";

/* Passwords. Stored as "scrypt$salt$hash", never as text. */

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, { N: 16384, r: 8, p: 1 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await derive(password, salt)).toString("base64url")}`;
}

const NO_USER = `scrypt$${"A".repeat(22)}$${"A".repeat(43)}`;

/** Does the same work when there is no such user, so timing doesn't reveal which usernames exist. */
export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [scheme, salt, hash] = (stored || NO_USER).split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const wanted = Buffer.from(hash, "base64url");
  const given = await derive(password, Buffer.from(salt, "base64url"));
  return wanted.length === given.length && timingSafeEqual(wanted, given) && !!stored;
}

/* Sessions. A token is "userId.issuedAt.signature", so nothing has to be stored for it. */

const SESSION_MS = 90 * 86_400_000;
const shared = globalThis as { splititDemoSecret?: string };

function secret(store: Store): string {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (store.kind === "memory-demo") return (shared.splititDemoSecret ??= randomBytes(32).toString("hex"));
  throw new ApiError(500, "Set AUTH_SECRET on the server to a random string of at least 32 characters");
}

const sign = (payload: string, key: string) => createHmac("sha256", key).update(payload).digest("base64url");

export function createToken(store: Store, user: User, now = Date.now()): string {
  const payload = `${user.id}.${now}`;
  return `${payload}.${sign(payload, secret(store))}`;
}

const signedOut = () => new ApiError(401, "Log in to continue");

export async function requireUser(store: Store, header: string | null): Promise<User> {
  const [id, issued, signature] = (/^Bearer (.+)$/.exec(header ?? "")?.[1] ?? "").split(".");
  if (!id || !issued || !signature) throw signedOut();
  const wanted = Buffer.from(sign(`${id}.${issued}`, secret(store)));
  const given = Buffer.from(signature);
  if (wanted.length !== given.length || !timingSafeEqual(wanted, given)) throw signedOut();
  if (Date.now() - Number(issued) > SESSION_MS) throw signedOut();

  const { users } = await store.read("users");
  const user = users.find((u) => u.id === id);
  if (!user || Number(issued) < Date.parse(user.passwordChangedAt)) throw signedOut();
  return user;
}

/* Limits on guessing. Kept in memory, so each server instance counts on its own. */

const WINDOW_MS = 15 * 60_000;
const attempts = new Map<string, { count: number; until: number }>();

export function limit(key: string, max: number) {
  const now = Date.now();
  if (attempts.size > 5000) for (const [k, a] of attempts) if (a.until < now) attempts.delete(k);
  const entry = attempts.get(key);
  if (!entry || entry.until < now) attempts.set(key, { count: 1, until: now + WINDOW_MS });
  else if (++entry.count > max) throw new ApiError(429, "Too many tries. Wait 15 minutes and try again.");
}
export const clearLimit = (key: string) => attempts.delete(key);
