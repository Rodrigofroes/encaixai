import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { AgendaSection } from "@/components/agenda/agendaSection";
import { ContactSection } from "@/components/contacts/contactSection";
import { HolidayClients } from "@/components/holidays/holidayClients";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { addDays } from "@/lib/agenda";
import { formatTime, toDay } from "@/lib/format";
import type { Appointment } from "@/types/entities/appointmentEntity";
import { fakeApi, ok, problem, url } from "./server";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const server = fakeApi();
const user = userEvent.setup();
const tomorrow = addDays(toDay(new Date()), 1);
const later = addDays(tomorrow, 1);
const at = (day: string, hour: string) => `${day}T${hour}:00-03:00`;
const everyDay = Array.from({ length: 7 }, (_, weekday) => ({ weekday, intervals: [{ opens_at: "09:00", closes_at: "18:00" }] }));

const booking = (id: string, name: string, hour: string, day = tomorrow): Appointment => ({
  id, status: "scheduled", sync_status: "synced", starts_at: at(day, hour), ends_at: at(day, hour.replace(":00", ":30")),
  attendee_name: null, notice: null, contact: { id: `c-${id}`, name, phone: "5511900000001" }, service: { id: "s1", name: "Corte" },
});

const pick = async (label: string | RegExp, option: string) => {
  const trigger = await screen.findByRole("combobox", { name: label });
  await waitFor(() => expect(trigger.hasAttribute("data-disabled")).toBe(false));
  await user.click(trigger);
  await user.click(await screen.findByRole("option", { name: option }));
};

beforeEach(() => {
  vi.clearAllMocks();
  server.use(
    http.get(url("/business-hours"), () => ok(everyDay)),
    http.get(url("/holidays"), () => ok([])),
    http.get(url("/services"), () => ok([{ id: "s1", name: "Corte", description: null, duration_minutes: 30, price_cents: null, active: true }])),
  );
});

test("agenda: abre o detalhe, remarca com motivo e mostra a mensagem", async () => {
  const sent: unknown[] = [];
  const asked: string[] = [];
  const item = booking("a1", "Ana Costa", "10:00");
  let conflict = true;
  server.use(
    http.get(url("/appointments"), ({ request }) => {
      const query = new URL(request.url).searchParams;
      const inside = query.get("from")! <= tomorrow && tomorrow <= query.get("to")!;
      return ok(inside ? [item] : []);
    }),
    http.get(url("/appointments/a1"), () => ok({ ...item, created_at: item.starts_at, history: [] })),
    http.get(url("/availability"), ({ request }) => {
      asked.push(new URL(request.url).search);
      return ok([at(later, "11:00"), at(later, "15:00")]);
    }),
    http.patch(url("/appointments/a1"), async ({ request }) => {
      sent.push(await request.json());
      return conflict ? ((conflict = false), problem(409, "conflict", "Esse horário acabou de ser ocupado")) : ok({ ...item, created_at: "", history: [] });
    }),
  );
  render(<AgendaSection />);
  await user.click((await screen.findAllByRole("button", { name: /Avançar um dia/ }))[0]);
  await user.click((await screen.findAllByRole("button", { name: "10:00, Ana Costa, Corte" }))[0]);
  expect(await screen.findByText("Nenhuma. O cliente marcou pelo WhatsApp.")).toBeDefined();
  expect(screen.getByRole("button", { name: "Abrir conversa" }).getAttribute("href")).toBe("/conversas?conversa=c-a1");
  await user.click(screen.getByRole("button", { name: "Remarcar" }));

  await screen.findByRole("heading", { name: "Remarcar Ana Costa" });
  await user.click(screen.getByRole("button", { name: "Remarcar e avisar" }));
  expect(await screen.findByText("Escolha a hora")).toBeDefined();
  expect(screen.getByText(/Diga o motivo/)).toBeDefined();
  await user.clear(screen.getByLabelText("Dia"));
  await user.type(screen.getByLabelText("Dia"), later);
  await pick("Hora", "11:00");
  await user.type(screen.getByLabelText("Motivo"), "Obra na loja");
  expect(screen.getByText(/^Olá, Ana! Precisamos mudar seu horário de Corte: .* Motivo: Obra na loja\. Se não puder/)).toBeDefined();
  await user.click(screen.getByRole("button", { name: "Remarcar e avisar" }));
  expect(await screen.findByText("Esse horário acabou de ser ocupado")).toBeDefined();
  const before = asked.length;
  await pick("Hora", "15:00"); // o recusado saiu, e a lista veio de novo
  expect(before).toBeGreaterThan(2);
  await user.click(screen.getByRole("button", { name: "Remarcar e avisar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent[1]).toEqual({ starts_at: at(later, "15:00"), reason: "Obra na loja" });
  expect(asked.at(-1)).toBe(`?date=${later}&appointment_id=a1`);
});

test("agenda: marca para um cliente que já escreveu", async () => {
  const sent: unknown[] = [];
  const ana = { id: "c1", name: "Ana Costa", phone: "5511900000001", last_contact_at: null, next_appointment_at: null, created_at: "" };
  server.use(
    http.get(url("/appointments"), () => ok([])),
    http.get(url("/contacts"), () => ok([ana])),
    http.get(url("/availability"), () => ok([at(tomorrow, "09:00")])),
    http.post(url("/appointments"), async ({ request }) => (sent.push(await request.json()), ok({}))),
  );
  render(<AgendaSection />);
  await user.click(await screen.findByRole("button", { name: "Novo agendamento" }));
  await user.click(await screen.findByRole("button", { name: "Marcar e avisar" }));
  expect(await screen.findByText("Escolha o cliente")).toBeDefined();
  await user.click(await screen.findByRole("button", { name: /Ana Costa/ }));
  await pick("Serviço", "Corte");
  await pick("Hora", formatTime(at(tomorrow, "09:00")));
  await user.click(screen.getByRole("button", { name: "Marcar e avisar" }));
  await waitFor(() => expect(sent).toEqual([{ contact_id: "c1", service_id: "s1", starts_at: at(tomorrow, "09:00"), attendee_name: null }]));
});

test("agenda: falha ao carregar tenta de novo", async () => {
  let broken = true;
  server.use(http.get(url("/appointments"), () => (broken ? problem(503, "unavailable", "Banco fora do ar") : ok([]))));
  render(<AgendaSection />);
  expect(await screen.findByText("Banco fora do ar")).toBeDefined();
  broken = false;
  await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
  expect(await screen.findByText("No Google Agenda")).toBeDefined();
});

test("feriado: remarca todos com um motivo, e quem falhou continua na lista", async () => {
  let left = [booking("a1", "Ana Costa", "10:00"), booking("a2", "Bruno Lima", "11:00")];
  const sent: Record<string, unknown> = {};
  let searches = 0;
  const changed = vi.fn();
  server.use(
    http.get(url("/holidays/h1/appointments"), () => ok(left)),
    http.get(url("/availability"), () => (searches++, ok([at(later, "09:00"), at(later, "15:00")]))),
    http.patch(url("/appointments/:id"), async ({ request, params }) => {
      sent[String(params.id)] = await request.json();
      if (params.id === "a2") return problem(409, "conflict", "Esse horário acabou de ser ocupado");
      left = left.filter(({ id }) => id !== params.id);
      return ok({});
    }),
  );
  const holiday = { id: "h1", date: tomorrow, name: "Folga", repeats_yearly: false, closed_from: null, closed_until: null, affected_appointments: 2 };
  render(
    <Dialog open>
      <DialogContent>
        <HolidayClients holiday={holiday} onChanged={changed} />
      </DialogContent>
    </Dialog>,
  );
  expect((await screen.findByLabelText<HTMLInputElement>("Dia para Ana Costa")).value).toBe(later);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Escolha um horário" }).disabled).toBe(true);
  await pick("Hora para Ana Costa", "09:00");
  await user.click(screen.getByRole("combobox", { name: "Hora para Bruno Lima" }));
  expect(await screen.findByRole("option", { name: "15:00" })).toBeDefined();
  expect(screen.queryByRole("option", { name: "09:00" })).toBeNull(); // já escolhido para a Ana
  await user.click(screen.getByRole("option", { name: "15:00" }));
  await user.click(screen.getByRole("button", { name: "Remarcar e avisar 2 clientes" }));
  expect(await screen.findByText("Esse horário acabou de ser ocupado")).toBeDefined();
  await waitFor(() => expect(screen.queryByText("Ana Costa")).toBeNull());
  expect(sent).toEqual({
    a1: { starts_at: at(later, "09:00"), reason: "Folga" },
    a2: { starts_at: at(later, "15:00"), reason: "Folga" },
  });
  expect(changed).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(searches).toBe(3)); // quem ficou vê os horários de agora
});

test("clientes: busca, abre e envia só o que mudou", async () => {
  const sent: unknown[] = [];
  const queries: (string | null)[] = [];
  const ana = { id: "c1", name: "Ana", phone: "5511900000001", last_contact_at: at(tomorrow, "09:00"), next_appointment_at: null, created_at: at(tomorrow, "09:00") };
  const detail = { ...ana, notes: null, appointments: [{ id: "a", service: "Corte", status: "cancelled", starts_at: at(tomorrow, "10:00"), ends_at: at(tomorrow, "10:30"), attendee_name: null }] };
  server.use(
    http.get(url("/contacts"), ({ request }) => {
      queries.push(new URL(request.url).searchParams.get("q"));
      return ok(queries.at(-1) === "zé" ? [] : [ana]);
    }),
    http.get(url("/contacts/c1"), () => ok(detail)),
    http.patch(url("/contacts/c1"), async ({ request }) => (sent.push(await request.json()), ok(detail))),
  );
  render(<ContactSection />);
  await user.click(await screen.findByRole("button", { name: "Ana" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Corte · cancelado")).toBeDefined();
  await user.type(dialog.getByLabelText("Observações"), "Prefere manhã");
  await user.click(dialog.getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent).toEqual([{ notes: "Prefere manhã" }]);
  await user.type(screen.getByLabelText("Buscar"), "zé");
  expect(await screen.findByText("Ninguém encontrado")).toBeDefined();
});
