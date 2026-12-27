"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { authService } from "@/lib/api/auth.service";
import { loginSchema, type LoginValues } from "@/lib/validations/login";
import { useSession } from "@/stores/session";

export type LoginProblem = { kind: "invalid" | "unavailable"; message: string } | { kind: "blocked"; until: number };

export function useLogin() {
  const setUser = useSession((state) => state.setUser);
  const [problem, setProblem] = useState<LoginProblem | null>(null);
  const [now, setNow] = useState(0);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const until = problem?.kind === "blocked" ? problem.until : null;
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) setProblem(null);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);

  /** Devolve `true` quando entrou. */
  const login = async (values: LoginValues): Promise<boolean> => {
    setProblem(null);
    const result = await authService.login(values);
    if (result.success) {
      // A tela de login continua na memória do Next: a senha não pode ficar nela
      form.reset();
      setUser(result.data);
      return true;
    }
    if (result.code === "rate_limited") {
      setNow(Date.now());
      setProblem({ kind: "blocked", until: Date.now() + (result.retryAfter ?? 60) * 1000 });
    } else if (result.code === "validation_error") {
      for (const field of ["email", "password"] as const) {
        if (result.fields[field]) form.setError(field, { message: result.fields[field] });
      }
    } else if (result.code === "unauthorized") {
      setProblem({ kind: "invalid", message: result.details });
      form.setFocus("password", { shouldSelect: true });
    } else {
      setProblem({ kind: "unavailable", message: result.details });
    }
    return false;
  };

  return { form, login, problem, secondsLeft: until === null ? 0 : Math.max(1, Math.ceil((until - now) / 1000)) };
}
