"use client";

import { CopyIcon, LinkIcon, QrCodeIcon, RefreshCwIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { IconBox } from "@/components/shared/iconBox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { formatPhone } from "@/lib/format";
import type { WhatsappConnection } from "@/types/entities/whatsappEntity";

const QR_STEPS = [
  "No WhatsApp do celular, abra Dispositivos conectados.",
  "Toque em Conectar dispositivo.",
  "Aponte a câmera para o QR Code.",
];
const CODE_STEPS = [
  "No WhatsApp do celular, abra Dispositivos conectados.",
  "Toque em Conectar dispositivo e em Conectar com número de telefone.",
  "Digite o código.",
];

interface MethodProps {
  icon: LucideIcon;
  title: string;
  description: string;
  steps: string[];
  className?: string;
  children: React.ReactNode;
}

function Method({ icon: Icon, title, description, steps, className, children }: MethodProps) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-1 flex-col gap-8">
        <div className="flex items-center gap-4">
          <IconBox>
            <Icon />
          </IconBox>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-2xl font-semibold">{title}</h2>
            <p className="text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-6">{children}</div>
        <ol className="flex flex-col gap-4">
          {steps.map((step, index) => (
            <li key={step} className="flex items-center gap-4">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary font-medium">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function PairingCode({ code }: { code: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Código copiado");
    } catch {
      // Sem HTTPS o navegador não deixa copiar
      toast.error("Não foi possível copiar", { description: "Digite o código no WhatsApp." });
    }
  };
  return (
    <>
      <p className="flex items-center gap-1 sm:gap-1.5">
        <span className="sr-only">{code}</span>
        {Array.from(code, (character, index) =>
          character === "-" ? (
            <span key={index} aria-hidden className="h-1 w-2.5 rounded-full bg-muted-foreground sm:w-3.5" />
          ) : (
            <span
              key={index}
              aria-hidden
              className="flex h-14 w-8 items-center justify-center rounded-lg border bg-secondary text-2xl font-semibold sm:h-19 sm:w-12 sm:text-3xl"
            >
              {character}
            </span>
          ),
        )}
      </p>
      <Button variant="secondary" onClick={copy}>
        <CopyIcon data-icon="inline-start" />
        Copiar código
      </Button>
    </>
  );
}

function CodeSkeleton() {
  return (
    <>
      <div aria-hidden className="flex gap-1.5">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-14 w-8 sm:h-19 sm:w-12" />
        ))}
      </div>
      <p className="text-muted-foreground">Isso leva alguns segundos.</p>
    </>
  );
}

interface PairingProps {
  connection: WhatsappConnection | null;
  /** Sem número, só o QR Code. */
  phone?: string;
  connecting: boolean;
  onRetry: () => void;
}

/** QR Code e código lado a lado; no celular, o código vem primeiro. */
export function Pairing({ connection, phone, connecting, onRetry }: PairingProps) {
  const qrCode = connection?.qr_code;
  const code = connection?.pairing_code;
  const showCode = !!phone || !!code;
  // Tentar outro código mantém o QR Code na tela, porque ele continua valendo
  const generatingCode = connecting && !qrCode;

  return (
    <div className={showCode ? "grid flex-1 gap-5 xl:grid-cols-2" : "grid flex-1"}>
      <Method
        icon={QrCodeIcon}
        title="QR Code"
        description="Para quem está com o celular em mãos"
        steps={QR_STEPS}
        className={showCode ? "max-xl:order-last" : undefined}
      >
        {qrCode ? (
          // eslint-disable-next-line @next/next/no-img-element -- imagem em `data:`, que não pode passar pelo cache do Next
          <img
            src={qrCode}
            alt="QR Code para conectar o WhatsApp"
            className="aspect-square w-full max-w-92 rounded-2xl bg-white p-5"
          />
        ) : (
          <div role="status" className="w-full max-w-92">
            <span className="sr-only">Gerando o QR Code</span>
            <Skeleton aria-hidden className="aspect-square rounded-2xl" />
          </div>
        )}
      </Method>
      {showCode && (
        <Method
          icon={LinkIcon}
          title="Código"
          description={phone ? `Para o número ${formatPhone(phone)}` : "Para o número informado"}
          steps={CODE_STEPS}
        >
          {code ? (
            <PairingCode code={code} />
          ) : generatingCode ? (
            <CodeSkeleton />
          ) : (
            <>
              <Alert variant="warning">
                <TriangleAlertIcon aria-hidden />
                <AlertTitle>Não foi possível gerar o código</AlertTitle>
                <AlertDescription>O QR Code continua valendo.</AlertDescription>
              </Alert>
              <Button variant="secondary" disabled={connecting} onClick={onRetry}>
                {connecting ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
                Tentar o código de novo
              </Button>
            </>
          )}
        </Method>
      )}
    </div>
  );
}
