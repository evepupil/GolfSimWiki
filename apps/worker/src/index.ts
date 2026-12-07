import { handleContactRequest } from "./contact-handler.js";
import type { WorkerEnv } from "./env.js";

const worker = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/contact" || url.pathname === "/api/contact/") {
      return handleContactRequest(request, env);
    }
    if (url.pathname.startsWith("/api/")) {
      return Response.json(
        { ok: false, error: "Not Found" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (env.ASSETS === undefined) {
      return new Response("Static assets binding missing.", { status: 500 });
    }
    return env.ASSETS.fetch(request);
  },
};

export default worker;
