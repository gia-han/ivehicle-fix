import { test } from "node:test";
import assert from "node:assert/strict";
import { AIUnavailable, gemini } from "../src/ai.ts";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const answer = (text: string) => json(200, { candidates: [{ content: { parts: [{ text: "thinking…", thought: true }, { text }] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } });

test("gemini: falls back past overloaded and retired models, hides thoughts, sends key as header", async () => {
  const calls: string[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    const model = url.split("/models/")[1]!.split(":")[0]!;
    calls.push(model);
    assert.equal((init.headers as Record<string, string>)["x-goog-api-key"], "k");
    assert.equal(url.includes("key="), false);
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.contents.map((c: any) => c.role), ["user", "model", "user"]);
    if (model === "busy") return json(503, { error: { message: "high demand" } });
    if (model === "retired") return json(404, { error: { message: "not found" } });
    return answer("Xin chào");
  }) as typeof fetch;
  const reply = await gemini("k", ["busy", "retired", "ok"], fake)("rules", [{ role: "user", text: "a" }, { role: "assistant", text: "b" }, { role: "user", text: "c" }]);
  assert.deepEqual(reply, { text: "Xin chào", model: "ok", inputTokens: 12, outputTokens: 3 });
  assert.deepEqual(calls, ["busy", "busy", "retired", "ok"]); // overloaded retried once, retired skipped
});

test("gemini: all models down -> AIUnavailable; empty answer -> polite fallback", async () => {
  await assert.rejects(gemini("k", ["a"], (async () => json(503, {})) as typeof fetch)("r", [{ role: "user", text: "x" }]), AIUnavailable);
  const blocked = await gemini("k", ["a"], (async () => json(200, { candidates: [{ finishReason: "SAFETY" }] })) as typeof fetch)("r", [{ role: "user", text: "x" }]);
  assert.match(blocked.text, /chưa thể trả lời/);
});

test("gemini: a hanging model is skipped after the timeout, without a retry", async () => {
  const calls: string[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    const model = url.split("/models/")[1]!.split(":")[0]!;
    calls.push(model);
    if (model === "slow") return new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));
    return answer("OK");
  }) as typeof fetch;
  let guardTimer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<never>((_, reject) => {
    guardTimer = setTimeout(() => reject(new Error("The abort timeout did not fire")), 1_000);
  });
  try {
    const reply = await Promise.race([gemini("k", ["slow", "fast"], fake, 50)("r", [{ role: "user", text: "x" }]), guard]);
    assert.equal(reply.model, "fast");
    assert.deepEqual(calls, ["slow", "fast"]);
  } finally {
    if (guardTimer) clearTimeout(guardTimer);
  }
});
