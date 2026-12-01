import { parseReflectionRequest, parseReflectionReply, type ReflectionRequest, type ReflectionReply } from "../reflection";

export class ReflectionFailure extends Error {
  constructor(public code: string, public status = 503) { super(code); }
}

export type ReflectionDependencies = {
  authenticate: () => Promise<boolean>;
  configured: () => boolean;
  reserve: (requestId: string) => Promise<"allowed" | "duplicate" | "daily_limit" | "monthly_limit">;
  validateSize: (input: ReflectionRequest) => boolean;
  generate: (input: ReflectionRequest) => Promise<ReflectionReply>;
  storeReview: (input: ReflectionRequest, reply: ReflectionReply) => Promise<void>;
};

export async function handleReflection(request: Request, dependencies: ReflectionDependencies) {
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) throw new ReflectionFailure("invalid_origin", 403);
    if (!await dependencies.authenticate()) throw new ReflectionFailure("unauthenticated", 401);
    if (!dependencies.configured()) throw new ReflectionFailure("not_configured");
    // Bound the actual stream too: Content-Length is optional and not trusted.
    const reader = request.body?.getReader();
    if (!reader) throw new ReflectionFailure("invalid_input", 400);
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_000) { await reader.cancel(); throw new ReflectionFailure("invalid_input", 400); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    let input: ReflectionRequest | null;
    try { input = parseReflectionRequest(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))); }
    catch { throw new ReflectionFailure("invalid_input", 400); }
    if (!input || !dependencies.validateSize(input)) throw new ReflectionFailure("invalid_input", 400);
    const reservation = await dependencies.reserve(input.requestId);
    if (reservation !== "allowed") throw new ReflectionFailure(reservation, reservation === "duplicate" ? 409 : 429);
    const reply = parseReflectionReply(await dependencies.generate(input), input.stage);
    if (!reply) throw new ReflectionFailure("unavailable");
    if (reply.assessment) await dependencies.storeReview(input, reply);
    return json({ ...reply, source: "openai" });
  } catch (error) {
    // Never serialize provider exceptions: they can contain submitted text/credentials.
    if (error instanceof ReflectionFailure) return json({ error: error.code }, error.status);
    return json({ error: "unavailable" }, 503);
  }
}
