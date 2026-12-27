/** Carrega do zero: o Next guarda telas visitadas, e o próximo usuário não pode vê-las. */
export function hardRedirect(url: string) {
  window.location.replace(url);
}
