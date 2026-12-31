// For someone who forgot their password:
//   node scripts/hash-password.mjs
// Paste the hash into their passwordHash cell in the Users tab and give them the password.
import { randomBytes, scryptSync } from "node:crypto";

const password = randomBytes(9).toString("base64url");
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
console.log(`Temporary password: ${password}`);
console.log(`passwordHash cell:  scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`);
