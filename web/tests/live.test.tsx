import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ConversationSection } from "@/components/conversations/conversationSection";
import { StatusSection } from "@/components/status/statusSection";
import { WhatsappSection } from "@/components/whatsapp/whatsappSection";
import { useSession } from "@/stores/session";
import { useWhatsapp } from "@/stores/whatsapp";
import { empty, fakeApi, ok, problem, url } from "./server";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const nav = vi.hoisted(() => ({ query: "", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));

const server = fakeApi();

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"], shouldAdvanceTime: true });
  vi.setSystemTime("2026-12-23T17:00:00Z");
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  nav.query = "";
  useSession.setState({ user: { id: "u1", name: "Ana Costa", email: "ana@empresa.com", role: "user" } });
  useWhatsapp.setState({ status: null });
});
afterEach(() => vi.useRealTimers());

const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const click = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));

const off = { status: "disconnected", name: null, qr_code: null, pairing_code: null, expires_at: null };
const qr = (letter: string) => `data:image/png;base64,${letter}`;
const waiting = (extra = {}) => ({
  ...off, status: "waiting", qr_code: qr("AAAA"), pairing_code: "ABCD-1234", expires_at: "2026-12-23T17:02:00Z", ...extra,
});

test("WhatsApp: mostra sempre o QR Code e o código mais novos, expira e não guarda nada", async () => {
  let current: object = off;
  let reads = 0;
  const sent: unknown[] = [];
  server.use(
    http.get(url("/whatsapp"), () => (reads++, ok(current))),
    http.post(url("/whatsapp/connection"), async ({ request }) => {
      sent.push(await request.json());
      return ok((current = waiting()));
    }),
  );
  const log = vi.spyOn(console, "log");
  const view = render(<WhatsappSection />);
  fireEvent.change(await screen.findByLabelText("Número do WhatsApp"), { target: { value: "(11) 90000-0001" } });
  await click("Gerar QR Code e código");
  expect(await screen.findByText("ABCD-1234")).toBeDefined();
  expect(sent).toEqual([{ phone: "5511900000001" }]);
  expect(screen.getByText(/Expira em [12]:/)).toBeDefined();
  expect(useWhatsapp.getState()).toMatchObject({ status: "waiting" });

  current = waiting({ qr_code: qr("BBBB"), pairing_code: "WXYZ-9876" });
  await later(3100);
  await waitFor(() => expect(screen.getByRole("img").getAttribute("src")).toBe(qr("BBBB")));
  expect(screen.getByText("WXYZ-9876")).toBeDefined();
  expect(JSON.stringify([useWhatsapp.getState(), { ...localStorage }, { ...sessionStorage }, location.href, log.mock.calls])).not.toMatch(/WXYZ|BBBB|ABCD/);

  current = off;
  await later(3100);
  expect(await screen.findByText("O QR Code e o código expiraram")).toBeDefined();
  view.unmount();
  const before = reads;
  await later(60_000);
  expect(reads).toBe(before);
});

test("WhatsApp: sem número só o QR Code; código que falhou mantém o QR Code e tenta de novo", async () => {
  let current: object = off;
  let posts = 0;
  server.use(
    http.get(url("/whatsapp"), () => ok(current)),
    http.post(url("/whatsapp/connection"), () => {
      posts += 1;
      return ok((current = waiting({ pairing_code: posts === 3 ? "ABCD-1234" : null })));
    }),
    http.delete(url("/whatsapp/connection"), () => ((current = off), empty())),
  );
  render(<WhatsappSection />);
  await click("Só o QR Code, sem informar o número");
  await screen.findByRole("img");
  expect(screen.queryByRole("heading", { name: "Código" })).toBeNull();
  await click("Cancelar");
  fireEvent.change(await screen.findByLabelText("Número do WhatsApp"), { target: { value: "11900000001" } });
  await click("Gerar QR Code e código");
  expect(await screen.findByText("Não foi possível gerar o código")).toBeDefined();
  expect(screen.getByRole("img")).toBeDefined();
  await click("Tentar o código de novo");
  expect(screen.getByRole("img")).toBeDefined();
  expect(await screen.findByText("ABCD-1234")).toBeDefined();
});

test("WhatsApp: desconectar pede confirmação", async () => {
  let removed = 0;
  server.use(
    http.get(url("/whatsapp"), () => ok({ ...off, status: "connected", name: "Barber" })),
    http.delete(url("/whatsapp/connection"), () => (removed++, empty())),
  );
  render(<WhatsappSection />);
  await click("Desconectar");
  const dialog = within(await screen.findByRole("alertdialog"));
  expect(removed).toBe(0);
  fireEvent.click(dialog.getByRole("button", { name: "Desconectar" }));
  expect(await screen.findByText("O agente não está atendendo")).toBeDefined();
  expect([removed, useWhatsapp.getState().status]).toEqual([1, "disconnected"]);
});

const message = (id: number, author: string, extra = {}) => ({
  id: `m${id}`, author, type: "text", text: `texto ${id}`, status: "sent", sent_at: new Date(Date.UTC(2026, 11, 23, 15, 0, id)).toISOString(), ...extra,
});
const agentOn = { active: true, paused_at: null, paused_by: null };
const contact = { id: "c1", name: "Ana Souza", phone: "5511900000001", agent: agentOn };

test("conversa: autores em texto, parar na hora e desfazer quando falha", async () => {
  nav.query = "conversa=c1";
  let answer: (response: Response) => void = () => {};
  const detail = { ...contact, created_at: "2026-10-12T12:00:00Z", appointments: [] };
  server.use(
    http.get(url("/conversations"), () => ok([{ ...contact, last_message: message(3, "team") }], { total: 1, page: 1, per_page: 20, total_pages: 1 })),
    http.get(url("/conversations/c1"), () => ok(detail)),
    http.get(url("/conversations/c1/messages"), () =>
      ok([message(3, "team"), message(2, "agent"), message(1, "customer", { type: "audio" })], { total: 3, page: 1, per_page: 50, total_pages: 1 })),
    http.patch(url("/conversations/c1"), () => new Promise<Response>((resolve) => (answer = resolve))),
  );
  render(<ConversationSection />);
  const thread = await screen.findByRole("region", { name: "Conversa com Ana Souza" });
  const text = thread.textContent ?? "";
  expect(text.indexOf("texto 1")).toBeLessThan(text.indexOf("texto 3"));
  expect(text).toMatch(/Cliente · áudio transcrito.*Agente.*Equipe, pelo celular/);
  expect(within(thread).queryByRole("textbox")).toBeNull();

  const [stop] = within(thread).getAllByRole("button", { name: "Parar agente" });
  fireEvent.click(stop);
  expect(await within(thread).findByText("O agente está parado nesta conversa")).toBeDefined();
  expect(within(thread).getByText(/Parado por Ana Costa: hoje/)).toBeDefined();
  const list = screen.getByRole("list", { name: "Conversas" });
  expect(within(list).getByText("Agente parado")).toBeDefined();
  await later(50);
  answer(problem(503, "unavailable", "Sem banco"));
  await waitFor(() => expect(within(list).queryByText("Agente parado")).toBeNull());
  expect(within(thread).queryByText("O agente está parado nesta conversa")).toBeNull();
  expect(toast.error).toHaveBeenCalledWith("Não foi possível parar o agente", { description: "Sem banco" });
});

test("conversas: a busca espera a digitação e volta para a primeira página", async () => {
  const asked: string[] = [];
  server.use(
    http.get(url("/conversations"), ({ request }) => {
      asked.push(new URL(request.url).search);
      return ok([{ ...contact, last_message: message(1, "customer") }], { total: 40, page: 1, per_page: 20, total_pages: 2 });
    }),
  );
  render(<ConversationSection />);
  await click("Próxima página");
  await waitFor(() => expect(asked).toEqual(["?page=1", "?page=2"]));
  const search = screen.getByLabelText("Buscar");
  for (const value of ["a", "an", "ana"]) fireEvent.change(search, { target: { value } });
  await later(400);
  await waitFor(() => expect(asked.at(-1)).toBe("?page=1&q=ana"));
  expect(asked.some((query) => /q=an?$/.test(query))).toBe(false);
  fireEvent.click(screen.getByRole("tab", { name: "Barradas" }));
  await waitFor(() => expect(asked.at(-1)).toBe("?page=1&q=ana&filter=blocked"));
});

test("status: 503 com relatório é resposta, e a API parada é explicada", async () => {
  const up = { postgres: "ok", rabbitmq: "ok", embeddings: "ok", "9router": "ok" };
  let reply = () => HttpResponse.json({ status: "ok", dependencies: up });
  server.use(http.get("*/api/health", () => reply()));
  render(<StatusSection />);
  expect(await screen.findByText("Tudo no ar")).toBeDefined();
  reply = () => HttpResponse.json({ status: "erro", dependencies: { ...up, rabbitmq: "erro" } }, { status: 503 });
  await click("Verificar agora");
  expect(await screen.findByText("Fila de mensagens: fora do ar")).toBeDefined();
  expect(screen.getByText(/O agente não recebe mensagens novas/)).toBeDefined();
  expect(screen.getAllByText("No ar")).toHaveLength(3);
  reply = () => problem(503, "unavailable", "A API não respondeu") as never;
  await later(30_100);
  expect(await screen.findByText("A API não respondeu")).toBeDefined();
  expect(screen.getAllByText("Sem informação")).toHaveLength(4);
});
