import Fastify, { type FastifyInstance } from "fastify";
import { HttpError, makeContext, type AppOptions } from "./core.ts";
import { alertRoutes } from "./routes/alerts.ts";
import { commonRoutes } from "./routes/common.ts";
import { consoleRoutes } from "./routes/console.ts";
import { customerRoutes } from "./routes/customer.ts";
import { dutyRoutes } from "./routes/duty.ts";
import { fieldRoutes } from "./routes/field.ts";

export type { AppOptions } from "./core.ts";

/** One API for three apps; each app's routes live in their own module under routes/. */
export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false, trustProxy: options.trustProxy ?? false, ajv: { customOptions: { removeAdditional: false } } });
  const webOrigins = new Set(options.webOrigins ?? []);
  if (webOrigins.size) {
    app.addHook("onRequest", async (request, reply) => {
      const origin = request.headers.origin;
      if (!origin || !webOrigins.has(origin)) return;
      reply.header("access-control-allow-origin", origin).header("vary", "Origin");
      if (request.method === "OPTIONS") {
        reply
          .header("access-control-allow-methods", "GET, POST, PATCH, DELETE, OPTIONS")
          .header("access-control-allow-headers", "Authorization, Content-Type")
          .header("access-control-max-age", "600");
        return reply.code(204).send();
      }
    });
  }

  app.setErrorHandler((error: any, request, reply) => {
    if (error.validation) return reply.status(400).send({ error: error.message });
    if (error instanceof HttpError) return reply.status(error.statusCode).send({ error: error.message });
    if (error.code === "23505") return reply.status(409).send({ error: "Dữ liệu bị trùng" });
    if (error.statusCode === 413) return reply.status(413).send({ error: "Tệp quá lớn (tối đa 5 MB)" });
    if (error.statusCode === 415) return reply.status(415).send({ error: "Định dạng không được hỗ trợ" });
    if (error.statusCode === 400 && error.code?.startsWith("FST_")) return reply.status(400).send({ error: "Yêu cầu không hợp lệ" }); // e.g. malformed JSON
    request.log.error(error);
    return reply.status(500).send({ error: "Lỗi máy chủ" });
  });

  const ctx = makeContext(app, options);
  commonRoutes(ctx);
  customerRoutes(ctx);
  fieldRoutes(ctx);
  dutyRoutes(ctx);
  alertRoutes(ctx);
  consoleRoutes(ctx);
  return app;
}
