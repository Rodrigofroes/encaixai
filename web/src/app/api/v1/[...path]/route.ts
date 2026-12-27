import { errorResponse, forward } from "@/lib/api/upstream";

/** CSRF: o navegador envia os cookies sozinho, então só o próprio painel pode alterar dados. */
function sameOrigin(request: Request): boolean {
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Recusa `..` e barras codificadas, que poderiam alcançar outra rota do servidor. */
function safePath(pathname: string): boolean {
  try {
    return pathname.split("/").every((raw) => {
      const part = decodeURIComponent(raw);
      return part !== "." && part !== ".." && !/[/\\\0]/.test(part);
    });
  } catch {
    return false;
  }
}

async function handle(request: Request) {
  if (request.method !== "GET" && !sameOrigin(request)) {
    return errorResponse(403, "forbidden", "Origem não permitida");
  }
  const { pathname } = new URL(request.url);
  if (!safePath(pathname)) return errorResponse(404, "not_found", "Rota não encontrada");
  return forward(request, pathname);
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
