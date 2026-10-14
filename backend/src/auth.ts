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
