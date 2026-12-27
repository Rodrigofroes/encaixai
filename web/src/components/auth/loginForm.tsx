"use client";

import { CircleXIcon, EyeIcon, EyeOffIcon, InfoIcon, LockIcon, MailIcon, TriangleAlertIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { useLogin } from "@/hooks/useLogin";
import { safeNext } from "@/lib/redirect";

function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} ${seconds === 1 ? "segundo" : "segundos"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { form, login, problem, secondsLeft } = useLogin();
  const [visible, setVisible] = useState(false);
  const { errors, isSubmitting } = form.formState;
  const expired = params.get("motivo") === "sessao" && !problem;
  const wrongPassword = problem?.kind === "invalid";

  const submit = form.handleSubmit(async (values) => {
    if (!(await login(values))) return;
    setVisible(false);
    router.replace(safeNext(params.get("next")));
  });

  return (
    <form noValidate method="post" onSubmit={submit} className="flex w-full max-w-110 flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold lg:text-[2.5rem]/12">Entrar</h1>
        <p className="text-muted-foreground">Use o email e a senha do painel.</p>
      </div>

      {expired && (
        <Alert variant="info" role="status">
          <InfoIcon aria-hidden />
          <AlertTitle>Sua sessão terminou</AlertTitle>
          <AlertDescription>Entre de novo para continuar.</AlertDescription>
        </Alert>
      )}
      {problem?.kind === "blocked" && (
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Muitas tentativas</AlertTitle>
          {/* O contador muda a cada segundo: ler sempre atrapalharia quem usa leitor de tela */}
          <AlertDescription aria-live="off">Tente de novo em {waitText(secondsLeft)}.</AlertDescription>
        </Alert>
      )}
      {(wrongPassword || problem?.kind === "unavailable") && (
        <Alert variant="destructive">
          <CircleXIcon aria-hidden />
          <AlertTitle>{problem.message}</AlertTitle>
        </Alert>
      )}

      <FieldGroup>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <MailIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              id="email"
              type="email"
              autoComplete="username"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "email-erro" : undefined}
              {...form.register("email")}
            />
          </InputGroup>
          <FieldError id="email-erro" errors={[errors.email]} />
        </Field>
        <Field data-invalid={!!errors.password || wrongPassword}>
          <FieldLabel htmlFor="password">Senha</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <LockIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              id="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={!!errors.password || wrongPassword}
              aria-describedby={errors.password ? "senha-erro" : undefined}
              {...form.register("password")}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-sm"
                aria-label="Mostrar senha"
                aria-pressed={visible}
                onClick={() => setVisible((value) => !value)}
              >
                {visible ? <EyeOffIcon /> : <EyeIcon />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <FieldError id="senha-erro" errors={[errors.password]} />
        </Field>
      </FieldGroup>

      <Button type="submit" disabled={isSubmitting || problem?.kind === "blocked"}>
        {isSubmitting && <Spinner data-icon="inline-start" />}
        Entrar
      </Button>
      <p className="text-center text-sm text-muted-foreground">Esqueceu a senha? Peça uma nova ao administrador.</p>
    </form>
  );
}
