"use client";

import { CircleXIcon, SmartphoneIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { usePolling } from "@/hooks/usePolling";
import { whatsappService } from "@/lib/api/whatsapp.service";
import { isActive } from "@/lib/navigation";
import { useWhatsapp } from "@/stores/whatsapp";

export function WhatsappBanner() {
  const { status, setStatus } = useWhatsapp();
  const onWhatsappPage = isActive(usePathname(), "/whatsapp");

  usePolling(async () => {
    const result = await whatsappService.status();
    // Em falha, vale a última situação conhecida: a tela Status mostra o que caiu
    if (result.success) setStatus(result.data);
  }, 60_000, { enabled: !onWhatsappPage });

  if (status !== "disconnected" || onWhatsappPage) return null;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      <Alert variant="destructive">
        <CircleXIcon aria-hidden />
        <AlertTitle>WhatsApp desconectado: o agente não está atendendo</AlertTitle>
        <AlertDescription>Conecte o número para voltar a responder os clientes.</AlertDescription>
      </Alert>
      <Link href="/whatsapp" className={buttonVariants()}>
        <SmartphoneIcon data-icon="inline-start" />
        Conectar
      </Link>
    </div>
  );
}
