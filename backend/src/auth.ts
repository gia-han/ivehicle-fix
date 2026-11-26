import type { GarageRole } from "./core.ts";
import { createHash, randomInt } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTVerifyGetKey } from "jose";

const appleIssuer = "https://appleid.apple.com";
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));

export interface AppleIdentity { sub: string; email?: string }

/** Verifies a Sign in with Apple identity token (signature, issuer, audience = app bundle id, expiry). */
export async function verifyAppleToken(identityToken: string, bundleId: string, keys: JWTVerifyGetKey = appleKeys): Promise<AppleIdentity> {
  const { payload } = await jwtVerify(identityToken, keys, { issuer: appleIssuer, audience: bundleId });
  if (typeof payload.sub !== "string") throw new Error("Apple token has no subject");
  return { sub: payload.sub, email: typeof payload.email === "string" ? payload.email : undefined };
}

/** Our own session token: HS256, 30 days, subject = user id. */
export class Sessions {
  #key: Uint8Array;
  constructor(secret: string) {
    if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
    this.#key = new TextEncoder().encode(secret);
  }
  issue(userId: string): Promise<string> {
    return new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime("30d").sign(this.#key);
  }
  async verify(token: string): Promise<string> {
    const { payload } = await jwtVerify(token, this.#key, { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") throw new Error("Session has no subject");
    return payload.sub;
  }
}

/** One-time sign-in codes for staff and technicians: 10 characters (≈ 50 bits), single use, 24 h, 5 wrong tries. Only the hash is stored. */
const codeAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
export const newSignInCode = () => Array.from({ length: 10 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join("");
export const hashSignInCode = (code: string) => createHash("sha256").update(code.toUpperCase().replace(/[\s-]/g, "")).digest("hex");

interface CodeStore { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, any>[] }> }
/**
 * Creates (or re-roles) a garage account by email and gives it a fresh sign-in code; used by the admin API and `scripts/invite.ts`.
 * Returns null when the email already belongs to a customer, so an admin can't take over a customer's account.
 */
export async function inviteStaff(q: CodeStore, email: string, displayName: string, role: GarageRole, now: Date) {
  const { rows } = await q.query(
    `insert into users (email, display_name, role) values ($1, $2, $3)
     on conflict (email) do update set role = excluded.role, display_name = case when excluded.display_name <> '' then excluded.display_name else users.display_name end
     where users.role <> 'customer' returning *`, [email.toLowerCase(), displayName.trim(), role]);
  if (!rows[0]) return null;
  const code = newSignInCode(), expiresAt = new Date(now.getTime() + 86_400_000);
  await q.query(`insert into sign_in_codes (user_id, code_hash, expires_at) values ($1, $2, $3)
                 on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`, [rows[0].id, hashSignInCode(code), expiresAt]);
  return { user: rows[0], signInCode: code, expiresAt };
}
