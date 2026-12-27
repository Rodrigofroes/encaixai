"use client";

import { ClockIcon, RefreshCwIcon } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirmDialog";
import { PageHeader } from "@/components/shared/pageHeader";
import { CardsSkeleton, EmptyState, ErrorState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConnectForm } from "@/components/whatsapp/connectForm";
import { Connected } from "@/components/whatsapp/connected";
import { Pairing } from "@/components/whatsapp/pairing";
import { useDialog } from "@/hooks/useDialog";
import { useSecondsLeft, useWhatsappConnection } from "@/hooks/useWhatsappConnection";

const HEADER = { title: "WhatsApp", description: "O número que o agente usa para atender." };

function Countdown({ expiresAt }: { expiresAt: string | null }) {
  const seconds = useSecondsLeft(expiresAt);
  return (
    <Badge variant="warning" dot>
      {seconds === null
        ? "Gerando..."
        : seconds === 0
          ? "Expirando..."
          : `Expira em ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
    </Badge>
  );
}

export function WhatsappSection() {
  const { connection, phone, connecting, expired, error, form, connect, disconnect, refresh } = useWhatsappConnection();
  const confirmation = useDialog();

  if (connecting || connection?.status === "waiting") {
    return (
      <>
        <PageHeader {...HEADER}>
          <Countdown key={connection?.expires_at} expiresAt={connection?.expires_at ?? null} />
          <Button variant="secondary" onClick={() => void disconnect()}>
            Cancelar
          </Button>
        </PageHeader>
        <Pairing connection={connection} phone={phone} connecting={connecting} onRetry={() => void connect(phone)} />
      </>
    );
  }

  if (!connection) {
    return (
      <>
        <PageHeader {...HEADER} />
        {error ? <ErrorState message={error} onRetry={() => void refresh()} /> : <CardsSkeleton count={2} />}
      </>
    );
  }

  if (connection.status === "connected") {
    return (
      <>
        <PageHeader {...HEADER}>
          <Badge variant="success" dot>
            Conectado
          </Badge>
        </PageHeader>
        <Connected name={connection.name} onDisconnect={() => confirmation.show()} />
        <ConfirmDialog
          open={confirmation.open}
          onOpenChange={confirmation.onOpenChange}
          title="Desconectar o WhatsApp?"
          description="O agente para de atender todos os clientes. Para voltar, será preciso conectar o celular de novo."
          confirmLabel="Desconectar"
          onConfirm={disconnect}
        />
      </>
    );
  }

  if (expired) {
    return (
      <>
        <PageHeader {...HEADER}>
          <Badge variant="secondary" dot>
            Expirado
          </Badge>
        </PageHeader>
        <EmptyState
          icon={ClockIcon}
          title={phone ? "O QR Code e o código expiraram" : "O QR Code expirou"}
          description="Gere de novo quando estiver com o celular em mãos."
        >
          <Button onClick={() => void connect(phone)}>
            <RefreshCwIcon data-icon="inline-start" />
            Gerar de novo
          </Button>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <PageHeader {...HEADER}>
        <Badge variant="destructive" dot>
          Desconectado
        </Badge>
      </PageHeader>
      <ConnectForm form={form} error={error} onConnect={connect} />
    </>
  );
}
