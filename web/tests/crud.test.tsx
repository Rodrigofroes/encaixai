import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { HolidaySection } from "@/components/holidays/holidaySection";
import { HoursSection } from "@/components/hours/hoursSection";
import { DocumentSection } from "@/components/knowledge/documentSection";
import { ServiceSection } from "@/components/services/serviceSection";
import { UserSection } from "@/components/users/userSection";
import { hardRedirect } from "@/lib/browser";
import { useSession } from "@/stores/session";
import { empty, fakeApi, ok, problem, url } from "./server";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/browser", () => ({ hardRedirect: vi.fn() }));

const server = fakeApi();
const user = userEvent.setup();
const click = async (name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
const me = { id: "u1", name: "Ana Costa", email: "ana@empresa.com", role: "admin" as const };

beforeEach(() => {
  vi.clearAllMocks();
  useSession.setState({ user: me });
});

const barba = { id: "s1", name: "Barba", description: null, duration_minutes: 30, price_cents: 3590, active: true };

test("serviço: cadastra em centavos e fecha a janela", async () => {
  const sent: unknown[] = [];
  server.use(
    http.get(url("/services"), () => ok(sent.length ? [barba] : [])),
    http.post(url("/services"), async ({ request }) => {
      sent.push(await request.json());
      return ok(barba);
    }),
  );
  render(<ServiceSection />);
  expect(await screen.findByText("Nenhum serviço cadastrado")).toBeDefined();
  await click("Novo serviço");
  await click("Salvar serviço");
  expect(await screen.findByText("Informe o nome")).toBeDefined();
  expect(sent).toHaveLength(0);
  await user.type(screen.getByLabelText("Nome"), " Barba ");
  await user.type(screen.getByLabelText("Duração"), "30");
  await user.type(screen.getByLabelText("Preço"), "35,90");
  await click("Salvar serviço");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent).toEqual([{ name: "Barba", description: null, duration_minutes: 30, price_cents: 3590, active: true }]);
  expect(await screen.findByText(/35,90/)).toBeDefined();
});

test("serviço: nome repetido e 422 vão para o campo, sem perder o digitado", async () => {
  const replies = [
    problem(409, "conflict", "Já existe um serviço com esse nome, ativo ou desativado"),
    problem(422, "validation_error", "Request validation failed", [{ field: "duration_minutes", message: "Duração inválida" }]),
    problem(503, "unavailable", "Banco fora do ar"),
  ];
  const sent: unknown[] = [];
  server.use(
    http.get(url("/services"), () => ok([barba])),
    http.patch(url("/services/s1"), async ({ request }) => {
      sent.push(await request.json());
      return replies.shift();
    }),
  );
  render(<ServiceSection />);
  await click("Editar Barba");
  expect(screen.getByLabelText<HTMLInputElement>("Preço").value).toBe("35,90");
  await user.type(screen.getByLabelText("Nome"), " nova");
  await click("Salvar serviço");
  expect(await screen.findByText(/Já existe um serviço/)).toBeDefined();
  const name = screen.getByLabelText<HTMLInputElement>("Nome");
  expect([name.value, name.getAttribute("aria-invalid")]).toEqual(["Barba nova", "true"]);
  await click("Salvar serviço");
  expect(await screen.findByText("Duração inválida")).toBeDefined();
  await click("Salvar serviço");
  expect(await screen.findByText("Banco fora do ar")).toBeDefined();
  expect(screen.getByRole("dialog")).toBeDefined();
  expect(sent).toEqual([{ name: "Barba nova" }, { name: "Barba nova" }, { name: "Barba nova" }]);
});

test("serviço: desativar confirma, reativar não, e a lista com erro tenta de novo", async () => {
  let active = true;
  let broken = true;
  server.use(
    http.get(url("/services"), () => (broken ? problem(503, "unavailable", "Sem banco") : ok([{ ...barba, active }]))),
    http.delete(url("/services/s1"), () => ((active = false), empty())),
    http.patch(url("/services/s1"), () => ((active = true), ok(barba))),
  );
  render(<ServiceSection />);
  expect(await screen.findByText("Sem banco")).toBeDefined();
  broken = false;
  await click("Tentar de novo");
  const toggle = await screen.findByRole("switch", { name: "Oferecer Barba" });
  await user.click(toggle);
  expect(within(await screen.findByRole("alertdialog")).getByText(/agendamentos já marcados são mantidos/)).toBeDefined();
  expect(active).toBe(true);
  await click("Desativar");
  expect(await screen.findByText("Inativo")).toBeDefined();
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await user.click(screen.getByRole("switch", { name: "Oferecer Barba" }));
  await waitFor(() => expect(screen.queryByText("Inativo")).toBeNull());
});

const NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

test("horários: envia o dia inteiro, barra sobreposição e fecha o dia", async () => {
  const days = NAMES.map((name, weekday) => ({
    weekday, name, intervals: weekday === 1 ? [{ opens_at: "09:00", closes_at: "12:00" }] : [],
  }));
  const sent: [string, unknown][] = [];
  server.use(
    http.get(url("/business-hours"), () => ok(days)),
    http.put(url("/business-hours/:day"), async ({ request, params }) => {
      const body = (await request.json()) as { intervals: [] };
      sent.push([params.day as string, body]);
      days[Number(params.day)].intervals = body.intervals;
      return ok(days[Number(params.day)]);
    }),
  );
  render(<HoursSection />);
  await click("Editar Segunda-feira");
  await click("Adicionar faixa");
  const second = within(screen.getByRole("group", { name: "Faixa 2" }));
  const type = async (label: string, value: string) => {
    const field = second.getByLabelText(label);
    await user.clear(field);
    await user.type(field, value);
  };
  await type("Abre", "11:00");
  await type("Fecha", "18:00");
  await click("Salvar horário");
  expect(await screen.findByText("Sobrepõe a faixa das 09:00")).toBeDefined();
  expect(sent).toEqual([]);
  await type("Abre", "14:00");
  await click("Salvar horário");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent).toEqual([["1", { intervals: [{ opens_at: "09:00", closes_at: "12:00" }, { opens_at: "14:00", closes_at: "18:00" }] }]]);

  await user.click(await screen.findByRole("switch", { name: "Atender: Segunda-feira" }));
  await click("Fechar o dia");
  await waitFor(() => expect(sent[1]).toEqual(["1", { intervals: [] }]));
});

test("feriado: parte do dia, data sem mudança de fuso e aviso de agendamentos", async () => {
  const sent: unknown[] = [];
  const saved = { id: "h1", date: "2090-12-24", name: "Véspera", repeats_yearly: true, closed_from: "12:00", closed_until: null, affected_appointments: 1 };
  let conflict = true;
  server.use(
    http.get(url("/holidays"), () => ok(sent.length > 1 ? [saved] : [])),
    http.post(url("/holidays"), async ({ request }) => {
      sent.push(await request.json());
      if (conflict) return ((conflict = false), problem(409, "conflict", "Já existe um feriado nessa data"));
      return ok(saved);
    }),
  );
  server.use(
    http.get(url("/holidays/h1/appointments"), () => ok([])),
    http.get(url("/business-hours"), () => ok([])),
  );
  render(<HolidaySection />);
  await click("Novo feriado");
  await user.type(screen.getByLabelText("Nome"), "Véspera");
  await user.type(screen.getByLabelText("Data"), "2090-12-24");
  await user.click(screen.getByRole("tab", { name: "Parte do dia" }));
  await click("Salvar feriado");
  expect(await screen.findByText("Informe ao menos um horário")).toBeDefined();
  await user.type(screen.getByLabelText("Fecha a partir de"), "12:00");
  await user.click(screen.getByRole("switch", { name: "Repetir todo ano" }));
  await click("Salvar feriado");
  expect(await screen.findByText("Já existe um feriado nessa data")).toBeDefined();
  await click("Salvar feriado");
  // Com clientes no dia, a lista deles abre sozinha
  expect(await screen.findByRole("heading", { name: "Clientes marcados: Véspera" })).toBeDefined();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent[1]).toEqual({ name: "Véspera", date: "2090-12-24", repeats_yearly: true, closed_from: "12:00", closed_until: null });
  expect(screen.getByRole("button", { name: "1 cliente marcado" })).toBeDefined();
  expect(await screen.findByText("Fecha às 12:00")).toBeDefined();
  expect(screen.getByText("Todo ano")).toBeDefined();
  expect(within(screen.getByRole("listitem")).getByText("24")).toBeDefined();
});

const document = (status: string, extra = {}) => ({
  id: "d1", filename: "empresa.md", size_bytes: 4300, status, error: null,
  created_at: "2026-12-23T12:00:00Z", updated_at: "2026-12-23T12:00:00Z", ...extra,
});

test("conhecimento: mesmo nome pergunta antes de substituir e a situação muda sozinha", async () => {
  let current = document("ready");
  let uploads = 0;
  server.use(
    http.get(url("/documents"), () => ok([current], { total: 1, page: 1, per_page: 20, total_pages: 1 })),
    http.post(url("/documents"), () => {
      uploads += 1;
      current = document("pending");
      return HttpResponse.json({ data: current }, { status: 202 });
    }),
  );
  render(<DocumentSection />);
  expect(await screen.findByText("Pronto")).toBeDefined();
  const input = screen.getByLabelText("Arquivo de conhecimento");
  await user.upload(input, new File(["a"], "EMPRESA.md"));
  expect(await screen.findByText("Substituir o arquivo?")).toBeDefined();
  expect(uploads).toBe(0);
  await click("Substituir");
  expect(await screen.findByText("Na fila")).toBeDefined();
  current = document("failed", { error: "ValueError: Arquivo sem texto" });
  expect(await screen.findByText(/Arquivo sem texto/, {}, { timeout: 4500 })).toBeDefined();
  expect(screen.queryByText(/ValueError/)).toBeNull();
  expect(uploads).toBe(1);
}, 10_000);

test("conhecimento: arquivo recusado não é enviado, e o motivo aparece", async () => {
  server.use(http.get(url("/documents"), () => ok([], { total: 0, page: 1, per_page: 20, total_pages: 0 })));
  render(<DocumentSection />);
  await screen.findByText("Nenhum arquivo enviado");
  await user.upload(screen.getByLabelText("Arquivo de conhecimento"), new File(["a"], "meus preços.md"));
  expect(await screen.findByText(/Renomeie "meus preços.md"/)).toBeDefined();
});

const people = [
  { ...me, active: true, created_at: "", updated_at: "" },
  { id: "u2", name: "Bruno Lima", email: "bruno@empresa.com", role: "user", active: true, created_at: "", updated_at: "" },
];

test("usuários: email repetido no campo e último administrador no topo", async () => {
  server.use(
    http.get(url("/users"), () => ok(people)),
    http.post(url("/users"), () => problem(409, "conflict", "Já existe um usuário com esse email")),
    http.patch(url("/users/u1"), () => problem(409, "conflict", "Este é o último administrador ativo")),
  );
  render(<UserSection />);
  await click("Novo usuário");
  await user.type(screen.getByLabelText("Nome"), "Carla");
  await user.type(screen.getByLabelText("Email"), "Bruno@Empresa.com");
  await user.type(screen.getByLabelText("Senha"), "12345");
  await click("Criar usuário");
  expect(await screen.findByText("Use ao menos 6 caracteres")).toBeDefined();
  await user.type(screen.getByLabelText("Senha"), "6");
  await click("Criar usuário");
  expect(await screen.findByText(/Já existe um usuário/)).toBeDefined();
  expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");
  await click("Cancelar");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await click("Editar Ana Costa");
  expect(screen.queryByLabelText("Senha")).toBeNull();
  await user.click(screen.getByRole("tab", { name: "Usuário" }));
  await click("Salvar usuário");
  expect(await screen.findByText("Este é o último administrador ativo")).toBeDefined();
  expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("false");
});

test("usuários: trocar a própria senha volta ao login; a de outro, não", async () => {
  const sent: unknown[] = [];
  server.use(
    http.get(url("/users"), () => ok(people)),
    http.patch(url("/users/:id"), async ({ request }) => (sent.push(await request.json()), ok(people[1]))),
  );
  render(<UserSection />);
  await click("Trocar a senha de Bruno Lima");
  await user.type(screen.getByLabelText("Nova senha"), " senha nova ");
  await click("Trocar senha");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent).toEqual([{ password: " senha nova " }]);
  expect(hardRedirect).not.toHaveBeenCalled();
  await click("Trocar a senha de Ana Costa");
  expect(screen.getByLabelText<HTMLInputElement>("Nova senha").value).toBe("");
  await user.type(screen.getByLabelText("Nova senha"), "outra-senha");
  await click("Trocar senha");
  await waitFor(() => expect(hardRedirect).toHaveBeenCalledWith("/login"));
});

test("usuários: perfil comum não pede a lista", async () => {
  useSession.setState({ user: { ...me, role: "user" } });
  // Sem rota declarada: qualquer pedido faria o teste falhar
  render(<UserSection />);
  expect(await screen.findByText("Só administradores entram aqui")).toBeDefined();
});
