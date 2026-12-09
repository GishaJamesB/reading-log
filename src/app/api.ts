// The JSON API behind the app: Library changes on the writable pool, and the
// chat, which only ever reads through the MCP server.
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type pg from "pg";
import { z } from "zod";
import * as lib from "../library.ts";
import { defaultLabel, validatePeriod } from "../shared/read-period.ts";
import type { BookInput, ToolCall } from "../shared/types.ts";

export type ChatHandler = (conversationId: string | undefined, message: string) =>
  Promise<{ conversationId: string; reply: string; toolCalls: ToolCall[] }>;

class BadRequest extends Error {
  constructor(message: string, readonly field?: string) { super(message); }
}

const required = (what: string) => z.string().trim().min(1, `${what} is required`);
const optional = z.string().trim().nullish().transform((s) => (s ? s : null));

const period = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("day"), date: z.string() }),
  z.object({ kind: z.literal("month"), year: z.number(), month: z.number() }),
  z.object({ kind: z.literal("year"), year: z.number() }),
  z.object({ kind: z.literal("range"), from: z.string(), to: z.string() }),
], "Choose when you read it");

const authorFields = z.object({ name: required("Name"), name_alt: optional });

const bookBody = z.object({
  title: required("Title"),
  title_alt: optional,
  author: z.union([z.object({ id: z.number().int() }), z.object({ new: authorFields })], "Choose an author"),
  period,
  read_label: optional,
});

const excerptBody = z.object({
  text: required("Text"),
  page: z.number().int("Page must be a whole number").positive("Page must be 1 or more").nullish()
    .transform((p) => p ?? null),
  note: optional,
});

const chatBody = z.object({ conversationId: z.string().nullish(), message: required("Message") });

async function parse<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new BadRequest("The request is not valid JSON");
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new BadRequest(issue.message, issue.path.length ? String(issue.path[0]) : undefined);
  }
  return r.data;
}

async function parseBook(c: Context): Promise<BookInput> {
  const b = await parse(c, bookBody);
  const problem = validatePeriod(b.period);
  if (problem) throw new BadRequest(problem, "period");
  // No label sent: use the suggested one for the period.
  const read_label = b.period.kind === "none" ? b.read_label : b.read_label ?? defaultLabel(b.period);
  return { ...b, read_label };
}

function id(c: Context): number {
  const raw = c.req.param("id") ?? "";
  if (!/^\d{1,15}$/.test(raw)) throw new lib.NotFound();
  return Number(raw);
}

/** Same messages wherever the author name came from; `field` says which input to show it under. */
function withConflictField(field: string) {
  return (err: unknown) => {
    if (err instanceof lib.Conflict && err.message.startsWith("An author")) throw Object.assign(err, { field });
    throw err;
  };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return ""; } };

export function createApi(deps: { db: pg.Pool; chat: ChatHandler }): Hono {
  const { db } = deps;
  const app = new Hono();

  // Only this machine's own pages may use the API: another website open in the
  // browser (or one whose name resolves to 127.0.0.1) must not read or change the log.
  app.use("/api/*", async (c, next) => {
    const origin = c.req.header("origin");
    if (!LOCAL_HOSTS.has(hostOf(c.req.url)) || (origin && !LOCAL_HOSTS.has(hostOf(origin)))) {
      return c.json({ error: "Forbidden" }, 403);
    }
    if ((c.req.method === "POST" || c.req.method === "PUT")
      && !(c.req.header("content-type") ?? "").startsWith("application/json")) {
      return c.json({ error: "Send JSON" }, 415);
    }
    await next();
  });

  app.use("/api/*", bodyLimit({
    maxSize: 1024 * 1024,
    onError: (c) => c.json({ error: "That is too long to save" }, 413),
  }));

  app.get("/api/books", async (c) => c.json(await lib.listBooks(db)));
  app.get("/api/books/:id", async (c) => c.json(await lib.getBook(db, id(c))));
  app.post("/api/books", async (c) =>
    c.json(await lib.createBook(db, await parseBook(c)).catch(withConflictField("author")), 201));
  app.put("/api/books/:id", async (c) => {
    const bookId = id(c);
    return c.json(await lib.updateBook(db, bookId, await parseBook(c)).catch(withConflictField("author")));
  });
  app.delete("/api/books/:id", async (c) => c.json(await lib.deleteBook(db, id(c))));

  app.get("/api/authors", async (c) => c.json(await lib.listAuthors(db)));
  app.put("/api/authors/:id", async (c) => {
    const authorId = id(c);
    return c.json(await lib.updateAuthor(db, authorId, await parse(c, authorFields)).catch(withConflictField("name")));
  });
  app.delete("/api/authors/:id", async (c) => {
    await lib.deleteAuthor(db, id(c));
    return c.body(null, 204);
  });

  app.post("/api/books/:id/excerpts", async (c) => {
    const bookId = id(c);
    return c.json(await lib.createExcerpt(db, bookId, await parse(c, excerptBody)), 201);
  });
  app.put("/api/excerpts/:id", async (c) => {
    const excerptId = id(c);
    return c.json(await lib.updateExcerpt(db, excerptId, await parse(c, excerptBody)));
  });
  app.delete("/api/excerpts/:id", async (c) => {
    await lib.deleteExcerpt(db, id(c));
    return c.body(null, 204);
  });

  app.post("/api/chat", async (c) => {
    const { conversationId, message } = await parse(c, chatBody);
    return c.json(await deps.chat(conversationId ?? undefined, message));
  });

  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  app.onError((err, c) => {
    if (err instanceof BadRequest) return c.json({ error: err.message, field: err.field }, 400);
    if (err instanceof lib.NotFound) return c.json({ error: err.message }, 404);
    if (err instanceof lib.Conflict) {
      return c.json({ error: err.message, field: (err as lib.Conflict & { field?: string }).field }, 409);
    }
    console.error(err);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  });

  return app;
}
