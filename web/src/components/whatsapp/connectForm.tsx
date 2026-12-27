"use client";

import { CircleXIcon, InfoIcon, LinkIcon, PhoneIcon, QrCodeIcon, SmartphoneIcon, type LucideIcon } from "lucide-react";
import type { UseFormReturn } from "react-hook-form";
import { TextField } from "@/components/shared/fields";
import { IconBox } from "@/components/shared/iconBox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ConnectionFields, ConnectionValues } from "@/lib/validations/whatsapp";

function Way({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4 rounded-xl bg-secondary p-5">
      <IconBox>
        <Icon />
      </IconBox>
      <div className="flex flex-col gap-0.5">
        <h3 className="font-semibold">{title}</h3>
        <p className="text-muted-foreground">{children}</p>
      </div>
    </li>
  );
}

interface ConnectFormProps {
  form: UseFormReturn<ConnectionFields, unknown, ConnectionValues>;
  error: string | null;
  onConnect: (phone?: string) => Promise<boolean>;
}

export function ConnectForm({ form, error, onConnect }: ConnectFormProps) {
  return (
    <>
      <Alert variant="destructive">
        <CircleXIcon aria-hidden />
        <AlertTitle>{error ?? "O agente não está atendendo"}</AlertTitle>
        <AlertDescription>As mensagens dos clientes só voltam a ser respondidas depois de conectar.</AlertDescription>
      </Alert>
      <div className="grid flex-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardContent className="flex flex-1 flex-col justify-between gap-8">
            <div className="flex flex-col gap-5">
              <IconBox variant="highlight" className="size-20 rounded-2xl [&_svg]:size-8 max-sm:hidden">
                <SmartphoneIcon />
              </IconBox>
              <div className="flex flex-col gap-2">
                <h2 className="text-2xl font-semibold text-balance lg:text-3xl">Conecte o número da empresa</h2>
                <p className="text-muted-foreground">Você recebe o QR Code e o código juntos e usa o que preferir.</p>
              </div>
            </div>
            <form
              noValidate
              method="post"
              className="flex flex-col gap-4"
              onSubmit={form.handleSubmit(async ({ phone }) => void (await onConnect(phone)))}
            >
              <TextField
                label="Número do WhatsApp"
                icon={PhoneIcon}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="(11) 90000-0001"
                hint="Com DDD. O código só funciona neste número."
                error={form.formState.errors.phone}
                {...form.register("phone")}
              />
              <Button type="submit">
                <QrCodeIcon data-icon="inline-start" />
                Gerar QR Code e código
              </Button>
              <Button variant="ghost" onClick={() => void onConnect()}>
                Só o QR Code, sem informar o número
              </Button>
            </form>
          </CardContent>
        </Card>
        <Card className="max-sm:hidden">
          <CardContent className="flex flex-1 flex-col gap-5">
            <h2 className="text-2xl font-semibold">Duas formas de conectar</h2>
            <ul className="flex flex-col gap-4">
              <Way icon={QrCodeIcon} title="QR Code">
                Aponte a câmera do celular para esta tela.
              </Way>
              <Way icon={LinkIcon} title="Código">
                Digite 8 letras e números no WhatsApp. Bom para quem abriu o painel no próprio celular.
              </Way>
            </ul>
            <Alert variant="info" role="note" className="mt-auto">
              <InfoIcon aria-hidden />
              <AlertTitle>Vale por cerca de 2 minutos</AlertTitle>
              <AlertDescription>Se expirar, é só gerar de novo.</AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
