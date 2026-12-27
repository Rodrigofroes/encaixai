import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { LoginForm } from "@/components/auth/loginForm";
import { authService } from "@/lib/api/auth.service";
import { safeNext } from "@/lib/redirect";
import { useSession } from "@/stores/session";
import type { ApiFailure } from "@/types/api";

const nav = vi.hoisted(() => ({ replace: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));
vi.mock("@/lib/api/auth.service", () => ({ authService: { login: vi.fn() } }));

const login = vi.mocked(authService.login);
const failure = (code: string, extra: Partial<ApiFailure> = {}): ApiFailure => ({
  success: false, code, details: "Email ou senha inválidos", fields: {}, ...extra,
});
const user = { id: "1", name: "Ana Costa", email: "ana@empresa.com", role: "user" as const };

beforeEach(() => {
  nav.query = "";
  nav.replace.mockClear();
  login.mockReset();
  useSession.setState({ user: null });
});

async function submit() {
  render(<LoginForm />);
  await userEvent.type(screen.getByLabelText("Email"), "ana@empresa.com");
  await userEvent.type(screen.getByLabelText("Senha"), "segredo");
  await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

test("entra, guarda o usuário, limpa a senha e volta à tela pedida", async () => {
  nav.query = "next=/servicos";
  login.mockResolvedValue({ success: true, data: user, meta: undefined });
  await submit();
  expect(nav.replace).toHaveBeenCalledWith("/servicos");
  expect(useSession.getState().user).toEqual(user);
  expect(screen.getByLabelText<HTMLInputElement>("Senha").value).toBe("");
});

test("campos vazios não chamam a API", async () => {
  render(<LoginForm />);
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
  expect(await screen.findByText("Informe o email")).toBeDefined();
  expect(screen.getByText("Informe a senha")).toBeDefined();
  expect(login).not.toHaveBeenCalled();
});

test("senha errada mostra o aviso e marca o campo", async () => {
  login.mockResolvedValue(failure("unauthorized"));
  await submit();
  expect(await screen.findByText("Email ou senha inválidos")).toBeDefined();
  expect(screen.getByLabelText("Senha").getAttribute("aria-invalid")).toBe("true");
  expect(nav.replace).not.toHaveBeenCalled();
});

test("bloqueio mostra o tempo e trava o botão até acabar", async () => {
  login.mockResolvedValue(failure("rate_limited", { retryAfter: 840 }));
  await submit();
  expect(await screen.findByText("Tente de novo em 14 minutos.")).toBeDefined();
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Entrar" });
  expect(button.disabled).toBe(true);
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 841_000);
  await waitFor(() => expect(button.disabled).toBe(false), { timeout: 2000 });
});

test("avisa quando a sessão terminou", () => {
  nav.query = "motivo=sessao";
  render(<LoginForm />);
  expect(screen.getByText("Sua sessão terminou")).toBeDefined();
});

test.each([
  ["/servicos?x=1", "/servicos?x=1"],
  [null, "/conversas"], ["/", "/conversas"], ["/login?next=/a", "/conversas"],
  ["https://site.test", "/conversas"], ["//site.test", "/conversas"], ["/\\site.test", "/conversas"],
  ["/.//site.test", "/conversas"], ["/\t/site.test", "/conversas"], ["javascript:alert(1)", "/conversas"],
])("destino %j vira %s", (next, expected) => {
  expect(safeNext(next)).toBe(expected);
});
