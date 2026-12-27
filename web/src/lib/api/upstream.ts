import "server-only";

// A API espera a Evolution Go ao gerar o QR Code, por isso o limite é folgado
const TIMEOUT_MS = 60_000;
const REQUEST_HEADERS = ["accept", "content-type"];
const RESPONSE_HEADERS = ["content-type", "content-disposition", "retry-after"];
const COOKIES = ["token", "refresh_token"];

export function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
}

function apiUrl(): URL {
  const url = new URL(process.env.API_URL || "http://localhost:8000");
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("API_URL precisa começar com http:// ou https://");
  return url;
}

/** Só os cookies da API seguem adiante; os de outros sistemas no mesmo endereço, não. */
function sessionCookies(header: string | null): string {
  return (header ?? "")
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => COOKIES.includes(pair.split("=")[0]))
    .join("; ");
}

/** O endereço da API não pode chegar ao navegador: o Location vira caminho. */
function publicLocation(location: string, base: URL): string {
  const url = new URL(location, base);
  return url.origin === base.origin ? url.pathname + url.search : location;
}

/** Repassa o pedido para `path` na API e devolve a resposta, sem guardar nada em cache. */
export async function forward(request: Request, path: string): Promise<Response> {
  try {
    const base = apiUrl();
    const target = new URL(base.pathname.replace(/\/$/, "") + path, base);
    target.search = new URL(request.url).search;

    const headers = new Headers();
    for (const name of REQUEST_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const cookies = sessionCookies(request.headers.get("cookie"));
    if (cookies) headers.set("cookie", cookies);

    const init: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    };
    if (request.body) {
      init.body = request.body;
      init.duplex = "half";
    }
    const upstream = await fetch(target, init);

    const answer = new Headers({ "Cache-Control": upstream.headers.get("cache-control") ?? "no-store" });
    for (const name of RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) answer.set(name, value);
    }
    const location = upstream.headers.get("location");
    if (location) answer.set("location", publicLocation(location, base));
    for (const cookie of upstream.headers.getSetCookie()) answer.append("set-cookie", cookie);
    return new Response(upstream.body, { status: upstream.status, headers: answer });
  } catch (reason) {
    if (!request.signal.aborted) {
      console.error("API sem resposta:", reason instanceof Error ? reason.name : "erro desconhecido");
    }
    return errorResponse(503, "unavailable", "A API não respondeu. Tente de novo em instantes.");
  }
}
