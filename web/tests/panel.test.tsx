import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { BottomBar } from "@/components/layout/bottomBar";
import { PanelShell } from "@/components/layout/panelShell";
import { AdminOnly } from "@/components/shared/adminOnly";
import { ConfirmDialog } from "@/components/shared/confirmDialog";
import { authService } from "@/lib/api/auth.service";
import { whatsappService } from "@/lib/api/whatsapp.service";
import { hardRedirect } from "@/lib/browser";
import { initials } from "@/lib/format";
import { useSession } from "@/stores/session";
import { useWhatsapp } from "@/stores/whatsapp";
import type { UserRole } from "@/types/entities/userEntity";

const nav = vi.hoisted(() => ({ pathname: "/servicos" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@/lib/browser", () => ({ hardRedirect: vi.fn() }));
vi.mock("@/lib/api/auth.service", () => ({ authService: { me: vi.fn(), logout: vi.fn() } }));
vi.mock("@/lib/api/whatsapp.service", () => ({ whatsappService: { status: vi.fn() } }));

const ok = <T,>(data: T) => ({ success: true as const, data, meta: undefined });
const fail = (code: string) => ({ success: false as const, code, details: "A API não respondeu", fields: {} });
const person = (role: UserRole) => ({ id: "1", name: "Ana Costa", email: "ana@empresa.com", role });

beforeEach(() => {
  vi.clearAllMocks();
  nav.pathname = "/servicos";
  useSession.setState({ user: null });
  useWhatsapp.setState({ status: null });
  vi.mocked(whatsappService.status).mockResolvedValue(ok("connected"));
});

test("sem login, a tela não aparece e vai para o login", async () => {
  vi.mocked(authService.me).mockResolvedValue(fail("unauthorized"));
  render(<PanelShell>segredo</PanelShell>);
  await waitFor(() => expect(hardRedirect).toHaveBeenCalledTimes(1));
  expect(screen.queryByText("segredo")).toBeNull();
});

test("API parada mostra o erro e tenta de novo", async () => {
  vi.mocked(authService.me).mockResolvedValueOnce(fail("unavailable")).mockResolvedValue(ok(person("admin")));
  render(<PanelShell>conteúdo</PanelShell>);
  await userEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
  expect(await screen.findByText("conteúdo")).toBeDefined();
  expect(hardRedirect).not.toHaveBeenCalled();
});

test.each([["admin", true], ["user", false]] as const)("perfil %s vê Usuários: %s", async (role, visible) => {
  useSession.setState({ user: person(role) });
  render(<PanelShell><AdminOnly>lista de usuários</AdminOnly></PanelShell>);
  const [menu] = await screen.findAllByRole("navigation", { name: "Principal" });
  expect(menu.textContent?.includes("Usuários")).toBe(visible);
  expect(!!screen.queryByText("lista de usuários")).toBe(visible);
  expect(!!screen.queryByText("Só administradores entram aqui")).toBe(!visible);
  expect(menu.querySelector("[aria-current=page]")?.textContent).toBe("Serviços");
  expect(menu.textContent).not.toMatch(/Início/);
});

test.each([["/conversas/1", "Conversas"], ["/horarios", "Mais"], ["/mais", "Mais"]])("celular em %s marca %s", (path, label) => {
  nav.pathname = path;
  const { container } = render(<BottomBar role="user" />);
  expect(container.querySelector("[aria-current=page]")?.textContent).toBe(label);
});

test("avisa quando o WhatsApp está desconectado, menos na tela dele", async () => {
  vi.mocked(whatsappService.status).mockResolvedValue(ok("disconnected"));
  useSession.setState({ user: person("user") });
  const view = render(<PanelShell>x</PanelShell>);
  expect(await screen.findByText(/o agente não está atendendo/)).toBeDefined();
  nav.pathname = "/whatsapp";
  view.rerender(<PanelShell>y</PanelShell>);
  expect(screen.queryByText(/o agente não está atendendo/)).toBeNull();
});

test("sair só recarrega quando a API confirma", async () => {
  useSession.setState({ user: person("user") });
  vi.mocked(authService.logout).mockResolvedValueOnce(fail("unavailable")).mockResolvedValue({ ...ok(undefined) });
  render(<PanelShell>x</PanelShell>);
  const button = await screen.findByRole("button", { name: "Sair" });
  await userEvent.click(button);
  expect(hardRedirect).not.toHaveBeenCalled();
  await userEvent.click(button);
  expect(hardRedirect).toHaveBeenCalledWith("/login");
});

test("a confirmação fecha só com sucesso", async () => {
  const onConfirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const onOpenChange = vi.fn();
  render(<ConfirmDialog open onOpenChange={onOpenChange} title="Desativar?" description="Dá para reativar." confirmLabel="Desativar" onConfirm={onConfirm} />);
  const button = await screen.findByRole("button", { name: "Desativar" });
  await userEvent.click(button);
  expect(onOpenChange).not.toHaveBeenCalled();
  await act(async () => button.click());
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

test.each([["Ana Maria Souza", "AS"], ["ágata", "Á"], ["  ", ""]])("iniciais de %j: %j", (name, expected) => {
  expect(initials(name)).toBe(expected);
});
