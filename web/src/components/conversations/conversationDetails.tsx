import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatAppointment, formatDate, formatMoment } from "@/lib/format";
import type { ConversationDetail } from "@/types/entities/conversationEntity";

const SYNC_NOTE = { pending: "confirmando na agenda", failed: "falhou na agenda", synced: null };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  );
}

/** Coluna da direita no computador e painel lateral nas telas menores. */
export function ConversationDetails({ conversation }: { conversation: ConversationDetail }) {
  const { agent, appointments, created_at } = conversation;
  return (
    <>
      <Card size="sm" className="shrink-0">
        <CardContent className="flex flex-col gap-4">
          <h3 className="text-lg font-semibold">Agendamentos</h3>
          {appointments.length ? (
            <ul className="flex flex-col gap-4">
              {appointments.map(({ id, service, starts_at, attendee_name, sync_status }) => (
                <li key={id} className="flex flex-col gap-0.5">
                  <span className="font-medium">{formatAppointment(starts_at)}</span>
                  <span className="text-sm text-muted-foreground">
                    {[service, attendee_name && `para ${attendee_name}`, SYNC_NOTE[sync_status]].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Nenhum horário marcado.</p>
          )}
        </CardContent>
      </Card>
      <Card size="sm" className="flex-1">
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col items-start gap-4">
            <h3 className="text-lg font-semibold">Agente</h3>
            <Badge variant={agent.active ? "success" : "warning"} dot>
              {agent.active ? "Respondendo" : "Parado"}
            </Badge>
          </div>
          {!agent.active && agent.paused_at && (
            <>
              <dl className="flex flex-col gap-4">
                <Fact label="Quem parou">{agent.paused_by ?? "Usuário removido"}</Fact>
                <Fact label="Desde">{formatMoment(agent.paused_at)}</Fact>
              </dl>
              <p className="text-sm text-muted-foreground">
                Ao voltar, ele recebe um resumo do que foi combinado e responde a partir da próxima mensagem.
              </p>
            </>
          )}
          <Separator />
          <h3 className="text-lg font-semibold">Cliente</h3>
          <dl>
            <Fact label="Primeiro contato">{formatDate(created_at)}</Fact>
          </dl>
        </CardContent>
      </Card>
    </>
  );
}
