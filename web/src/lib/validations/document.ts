export const MAX_BYTES = 512 * 1024;

/** A API guarda em minúsculas: "A.md" substitui "a.md". */
export const storedName = (file: File) => file.name.trim().toLowerCase();

/** Motivo para recusar antes de enviar, com as mesmas regras da API. */
export function documentProblem(file: File): string | null {
  const name = storedName(file);
  if (!name.endsWith(".md")) return `"${file.name}" não é um arquivo .md`;
  if (name.includes("..") || !/^[a-z0-9_-][a-z0-9._-]{0,120}\.md$/.test(name)) {
    return `Renomeie "${file.name}": use só letras sem acento, números, "-", "_" e ".", sem espaços`;
  }
  if (!file.size) return `"${file.name}" está vazio`;
  if (file.size > MAX_BYTES) return `"${file.name}" passa de 512 KB. Divida em arquivos menores`;
  return null;
}
