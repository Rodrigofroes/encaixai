"use client";

import { BotIcon, CircleCheckIcon, CircleXIcon, CpuIcon, DatabaseIcon, RefreshCwIcon, ServerIcon, type LucideIcon } from "lucide-react";
import { IconBox } from "@/components/shared/iconBox";
import { PageHeader } from "@/components/shared/pageHeader";
import { CardsSkeleton } from "@/components/shared/states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useHealth } from "@/hooks/useHealth";
import { formatTime } from "@/lib/format";
import { DEPENDENCIES, type Dependency } from "@/types/entities/healthEntity";

const INFO: Record<Dependency, { icon: LucideIcon; name: string; about: string; impact: string }> = {
  postgres: {
    icon: DatabaseIcon,
    name: "Banco de dados",
    about: "PostgreSQL. Agendamentos, clientes e conversas.",
    impact: "O agente não responde, e o painel não carrega nem salva nada.",
  },
  rabbitmq: {
    icon: ServerIcon,
    name: "Fila de mensagens",
    about: "RabbitMQ no CloudAMQP. Traz as mensagens do WhatsApp.",
    impact: "O agente não recebe mensagens novas, e arquivos enviados ficam esperando. Verifique o painel do CloudAMQP.",
  },
  embeddings: {
    icon: CpuIcon,
    name: "Embeddings",
    about: "Busca na base de conhecimento.",
    impact: "O agente não consulta os arquivos de conhecimento, e arquivos novos não ficam prontos.",
  },
  "9router": {
    icon: BotIcon,
    name: "Modelo de linguagem",
    about: "9router. É quem escreve as respostas.",
    impact: "O agente não escreve respostas nem entende áudios. Verifique se o 9router está aberto.",
  },
};

const VIEW = {
  ok: { label: "No ar", variant: "success" },
  erro: { label: "Fora do ar", variant: "destructive" },
  unknown: { label: "Sem informação", variant: "secondary" },
} as const;

export function StatusSection() {
  const { state, checking, checkNow } = useHealth();
  const report = state?.report;
  const down = report ? DEPENDENCIES.filter((name) => report[name] !== "ok") : [];

  return (
    <>
      <PageHeader title="Status" description={state ? `Verificado às ${formatTime(state.checkedAt)}` : "Verificando..."}>
        <Button variant="secondary" disabled={checking || !state} onClick={checkNow}>
          {checking ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
          Verificar agora
        </Button>
      </PageHeader>

      {!state ? (
        <CardsSkeleton count={4} />
      ) : (
        <>
          {!report ? (
            <Alert variant="destructive">
              <CircleXIcon aria-hidden />
              <AlertTitle>A API não respondeu</AlertTitle>
              <AlertDescription>
                O painel não carrega nem salva nada, e não dá para saber como estão os outros serviços. Verifique se a API está rodando.
              </AlertDescription>
            </Alert>
          ) : down.length ? (
            down.map((name) => (
              <Alert key={name} variant="destructive">
                <CircleXIcon aria-hidden />
                <AlertTitle>{INFO[name].name}: fora do ar</AlertTitle>
                <AlertDescription>{INFO[name].impact}</AlertDescription>
              </Alert>
            ))
          ) : (
            <Alert variant="success" role="status">
              <CircleCheckIcon aria-hidden />
              <AlertTitle>Tudo no ar</AlertTitle>
              <AlertDescription>O agente tem o que precisa para atender.</AlertDescription>
            </Alert>
          )}
          <ul className="grid flex-1 auto-rows-fr gap-5 sm:grid-cols-2">
            {DEPENDENCIES.map((name) => {
              const { icon: Icon, name: title, about } = INFO[name];
              const { label, variant } = VIEW[report ? (report[name] === "ok" ? "ok" : "erro") : "unknown"];
              return (
                <li key={name} className="grid">
                  <Card className={variant === "destructive" ? "border-destructive" : undefined}>
                    <CardContent className="flex flex-1 flex-col justify-between gap-8">
                      <div className="flex items-start justify-between gap-3">
                        <IconBox variant={variant === "secondary" ? "default" : variant} className="size-18 rounded-2xl [&_svg]:size-7">
                          <Icon />
                        </IconBox>
                        <Badge variant={variant} dot>
                          {label}
                        </Badge>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <h2 className="text-2xl font-semibold lg:text-3xl">{title}</h2>
                        <p className="text-muted-foreground">{about}</p>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
