import { ActivityIcon, CircleCheckIcon, HandIcon, MessageCircleIcon, UnplugIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { IconBox } from "@/components/shared/iconBox";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface TipProps {
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
  linkIcon: LucideIcon;
  linkLabel: string;
}

function Tip({ icon: Icon, title, description, href, linkIcon: LinkIcon, linkLabel }: TipProps) {
  return (
    <Card>
      <CardContent className="flex flex-1 flex-col gap-5">
        <IconBox>
          <Icon />
        </IconBox>
        <div className="flex flex-1 flex-col gap-1.5">
          <h2 className="text-2xl font-semibold">{title}</h2>
          <p className="text-muted-foreground">{description}</p>
        </div>
        <Link href={href} className={buttonVariants({ variant: "secondary" })}>
          <LinkIcon data-icon="inline-start" />
          {linkLabel}
        </Link>
      </CardContent>
    </Card>
  );
}

export function Connected({ name, onDisconnect }: { name: string | null; onDisconnect: () => void }) {
  return (
    <>
      <Card>
        <CardContent className="flex flex-wrap items-center gap-6">
          <IconBox variant="success" className="size-24 rounded-3xl [&_svg]:size-8">
            <CircleCheckIcon />
          </IconBox>
          <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
            <h2 className="text-3xl font-semibold wrap-anywhere">{name ?? "Número conectado"}</h2>
            <p className="text-muted-foreground">Conectado. O agente está atendendo.</p>
          </div>
          <Button variant="destructive" className="max-sm:w-full" onClick={onDisconnect}>
            <UnplugIcon data-icon="inline-start" />
            Desconectar
          </Button>
        </CardContent>
      </Card>
      <div className="grid flex-1 gap-5 sm:grid-cols-2">
        <Tip
          icon={HandIcon}
          title="Quer assumir uma conversa?"
          description="Não precisa desconectar. Pare o agente só naquela conversa e responda pelo celular."
          href="/conversas"
          linkIcon={MessageCircleIcon}
          linkLabel="Abrir conversas"
        />
        <Tip
          icon={ActivityIcon}
          title="Algo não está respondendo?"
          description="Veja se a fila de mensagens e o modelo estão no ar."
          href="/status"
          linkIcon={ActivityIcon}
          linkLabel="Abrir status"
        />
      </div>
    </>
  );
}
