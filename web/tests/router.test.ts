// @vitest-environment node
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { GET, POST } from "@/app/api/v1/[...path]/route";

const PANEL = "http://painel.test";
let server: Server;
let seen: { method?: string; url?: string; headers: IncomingMessage["headers"]; body: string }[] = [];
let answer: (response: ServerResponse) => void;

beforeAll(async () => {
  server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    seen.push({ method: request.method, url: request.url, headers: request.headers, body });
    answer(response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});
afterAll(() => void server.close());

beforeEach(() => {
  seen = [];
  answer = (response) => response.end("{}");
  vi.stubEnv("API_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
});

const call = (path: string, init: RequestInit = {}) =>
  new Request(PANEL + path, { ...init, headers: { host: "painel.test", ...init.headers } });
const post = (path: string, init: RequestInit = {}) =>
  POST(call(path, { method: "POST", ...init, headers: { origin: PANEL, ...init.headers } }));

test("repassa método, busca, corpo e só os cookies da API", async () => {
  await post("/api/v1/services?active=true", {
    body: '{"name":"Barba"}',
    headers: { "content-type": "application/json", cookie: "outro=x; token=a; refresh_token=b", authorization: "Bearer z" },
  });
  expect(seen[0]).toMatchObject({ method: "POST", url: "/api/v1/services?active=true", body: '{"name":"Barba"}' });
  expect(seen[0].headers.cookie).toBe("token=a; refresh_token=b");
  expect(seen[0].headers.authorization).toBeUndefined();
  expect(seen[0].headers.origin).toBeUndefined();
});

test("devolve os dois Set-Cookie, o status e os cabeçalhos úteis", async () => {
  answer = (response) => {
    response.writeHead(429, { "Set-Cookie": ["token=a; HttpOnly", "refresh_token=b; HttpOnly"], "Retry-After": "840", Server: "uvicorn" });
    response.end("{}");
  };
  const response = await post("/api/v1/auth/login", { body: "{}" });
  expect(response.status).toBe(429);
  expect(response.headers.getSetCookie()).toEqual(["token=a; HttpOnly", "refresh_token=b; HttpOnly"]);
  expect(response.headers.get("retry-after")).toBe("840");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("server")).toBeNull();
});

test("resposta 204 e upload passam", async () => {
  answer = (response) => response.writeHead(204).end();
  const form = new FormData();
  form.set("file", new Blob(["# Título"]), "base.md");
  const response = await post("/api/v1/documents", { body: form });
  expect(response.status).toBe(204);
  expect(seen[0].headers["content-type"]).toContain("multipart/form-data; boundary=");
  expect(seen[0].body).toContain("# Título");
});

test("Location da API vira caminho do painel", async () => {
  answer = (response) => response.writeHead(307, { Location: `${process.env.API_URL}/api/v1/services` }).end();
  const response = await GET(call("/api/v1/services/"));
  expect(response.headers.get("location")).toBe("/api/v1/services");
});

test.each([["http://site.test"], ["null"], [""]])("origem %j é recusada", async (origin) => {
  const response = await post("/api/v1/services", { body: "{}", headers: { origin } });
  expect(response.status).toBe(403);
  expect(seen).toHaveLength(0);
});

test.each(["/api/v1/x%2f..%2fy", "/api/v1/a%5cb", "/api/v1/%00", "/api/v1/%zz"])("caminho %s é recusado", async (path) => {
  expect((await GET(call(path))).status).toBe(404);
  expect(seen).toHaveLength(0);
});

test("API parada responde 503 no formato da API, sem mostrar o endereço", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("API_URL", "http://127.0.0.1:1");
  const response = await GET(call("/api/v1/auth/me"));
  const body = await response.text();
  expect(response.status).toBe(503);
  expect(JSON.parse(body).error.code).toBe("unavailable");
  expect(body + JSON.stringify(log.mock.calls)).not.toContain("127.0.0.1");
});
