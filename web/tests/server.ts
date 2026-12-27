import { HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";

/** API falsa: cada teste declara as rotas que usa, e o resto é erro. */
export function fakeApi() {
  const server = setupServer();
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
  return server;
}

export const url = (path: string) => `*/api/v1${path}`;
export const ok = (data: unknown, meta?: object) => HttpResponse.json({ data, meta });
export const empty = () => new HttpResponse(null, { status: 204 });
export const problem = (status: number, code: string, message: string, details?: { field: string; message: string }[]) =>
  HttpResponse.json({ error: { code, message, details } }, { status });
