export const HOME = "/conversas";

/** Aceita só caminho do próprio painel, para o login não levar a outro site. */
export function safeNext(next: string | null | undefined): string {
  if (!next?.startsWith("/")) return HOME;
  try {
    const base = "http://painel.local";
    const url = new URL(next, base);
    if (url.origin !== base || url.pathname === "/" || url.pathname === "/login") return HOME;
    // Depois de resolvido, "/.//site.com" vira "//site.com"
    if (url.pathname.startsWith("//")) return HOME;
    return url.pathname + url.search;
  } catch {
    return HOME;
  }
}

export function loginUrl({ expired = false } = {}): string {
  const params = new URLSearchParams();
  if (expired) params.set("motivo", "sessao");
  const here = window.location.pathname + window.location.search;
  if (safeNext(here) === here) params.set("next", here);
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}
