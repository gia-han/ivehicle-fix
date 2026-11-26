// Push notifications straight to Apple (APNs, HTTP/2, token auth with a .p8 key). iPhone only, so no Firebase in between.
import { connect, type ClientHttp2Session } from "node:http2";
import { importPKCS8, SignJWT } from "jose";

export interface PushDevice { token: string; environment: "sandbox" | "production" }
export interface PushMessage { title: string; body: string; data: Record<string, string> }
/** "gone": Apple says the token is dead (app removed, notifications reset); the caller forgets it. */
export type PushSender = (device: PushDevice, message: PushMessage) => Promise<"sent" | "gone" | "failed">;

export function apns(options: { keyPem: string; keyId: string; teamId: string; topic: string; origin?: (environment: PushDevice["environment"]) => string /* tests */ }): PushSender {
  let jwt: { value: string; at: number } | undefined;
  const authToken = async () => {
    // Apple wants a token newer than 1 h and refreshed at most every 20 min.
    if (!jwt || Date.now() - jwt.at > 45 * 60_000) {
      const key = await importPKCS8(options.keyPem, "ES256");
      jwt = { value: await new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: options.keyId }).setIssuer(options.teamId).setIssuedAt().sign(key), at: Date.now() };
    }
    return jwt.value;
  };
  const sessions = new Map<string, ClientHttp2Session>();
  const session = (environment: PushDevice["environment"]) => {
    const open = sessions.get(environment);
    if (open && !open.closed && !open.destroyed) return open;
    const created = connect(options.origin?.(environment) ?? (environment === "production" ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com"));
    created.on("error", () => sessions.delete(environment)).on("close", () => sessions.delete(environment));
    created.unref(); // an idle connection must not keep the server process alive
    sessions.set(environment, created);
    return created;
  };

  return async (device, message) => {
    const headers = { ":method": "POST", ":path": `/3/device/${device.token}`, authorization: `bearer ${await authToken()}`, "apns-topic": options.topic, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" };
    return new Promise((resolve) => {
      let status = 0, body = "";
      const request = session(device.environment).request(headers);
      request.setTimeout(10_000, () => request.close());
      request.setEncoding("utf8");
      request.on("response", (h) => { status = Number(h[":status"]); });
      request.on("data", (chunk) => { body += chunk; });
      request.on("error", () => resolve("failed"));
      request.on("close", () => {
        const reason = (() => { try { return JSON.parse(body).reason as string; } catch { return ""; } })();
        resolve(status === 200 ? "sent" : status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" ? "gone" : "failed");
      });
      request.end(JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: "default" }, ...message.data }));
    });
  };
}
