import { http as mock, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

// Cada teste começa sem renovação anterior
let api: typeof import("@/lib/api/client");
beforeEach(async () => {
  vi.resetModules();
  api = await import("@/lib/api/client");
});

const denied = () => HttpResponse.json({ error: { code: "unauthorized", message: "Faça login" } }, { status: 401 });

function session({ refreshStatus = 204 } = {}) {
  let valid = false;
  const count = { refresh: 0, calls: 0 };
  server.use(
    mock.post("*/api/v1/auth/refresh", () => {
      count.refresh += 1;
      if (refreshStatus !== 204) return refreshStatus === 401 ? denied() : new HttpResponse(null, { status: refreshStatus });
      valid = true;
      return new HttpResponse(null, { status: 204 });
    }),
    mock.get("*/api/v1/services", () => {
      count.calls += 1;
      return valid ? HttpResponse.json({ data: ["ok"], meta: { total: 1 } }) : denied();
    }),
  );
  return count;
}

test("cinco pedidos com 401 geram uma única renovação e todos se completam", async () => {
  const count = session();
  const results = await Promise.all(Array.from({ length: 5 }, () => api.request<string[]>({ url: "/services" })));
  expect(results.every((result) => result.success)).toBe(true);
  expect(count).toEqual({ refresh: 1, calls: 10 });
});

test("401 que chega depois da renovação só repete o pedido", async () => {
  const count = { refresh: 0 };
  let calls = 0;
  let release = () => {};
  const late = new Promise<void>((resolve) => (release = resolve));
  server.use(
    mock.post("*/api/v1/auth/refresh", () => {
      count.refresh += 1;
      return new HttpResponse(null, { status: 204 });
    }),
    mock.get("*/api/v1/slow", async () => {
      calls += 1;
      if (calls > 1) return HttpResponse.json({ data: "ok" });
      await late;
      return denied();
    }),
    mock.get("*/api/v1/fast", () => (count.refresh ? HttpResponse.json({ data: "ok" }) : denied())),
  );
  const slow = api.request({ url: "/slow" });
  expect((await api.request({ url: "/fast" })).success).toBe(true);
  release();
  expect((await slow).success).toBe(true);
  expect(count.refresh).toBe(1);
});

test("renovação recusada encerra a sessão uma vez, sem laço", async () => {
  const count = session({ refreshStatus: 401 });
  const expired = vi.fn();
  api.setSessionExpiredHandler(expired);
  const result = await api.request({ url: "/services" });
  expect(result).toMatchObject({ success: false, code: "unauthorized" });
  expect(count).toEqual({ refresh: 1, calls: 1 });
  expect(expired).toHaveBeenCalledTimes(1);
});

test("falha do servidor na renovação não encerra a sessão", async () => {
  session({ refreshStatus: 503 });
  const expired = vi.fn();
  api.setSessionExpiredHandler(expired);
  expect(await api.request({ url: "/services" })).toMatchObject({ success: false, code: "unavailable" });
  expect(expired).not.toHaveBeenCalled();
});

test("senha errada não tenta renovar", async () => {
  const count = session();
  server.use(mock.post("*/api/v1/auth/login", denied));
  expect((await api.request({ method: "POST", url: "/auth/login" })).success).toBe(false);
  expect(count.refresh).toBe(0);
});

test("erros por campo e tempo de espera chegam prontos", async () => {
  server.use(
    mock.post("*/api/v1/services", () =>
      HttpResponse.json(
        { error: { code: "validation_error", message: "Falha de validação", details: [{ field: "name", message: "Obrigatório", code: "required" }] } },
        { status: 422, headers: { "Retry-After": "30" } },
      ),
    ),
  );
  expect(await api.request({ method: "POST", url: "/services" })).toEqual({
    success: false, code: "validation_error", details: "Falha de validação", fields: { name: "Obrigatório" }, retryAfter: 30,
  });
});
