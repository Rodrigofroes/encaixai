import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/loginForm";
import { Eyes } from "@/components/shared/eyes";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col gap-8 p-3 lg:flex-row lg:gap-5 lg:p-5">
      <section className="flex h-67.5 shrink-0 items-center justify-center rounded-[2rem] bg-brand text-brand-foreground lg:h-auto lg:flex-1 lg:shrink lg:flex-col lg:items-start lg:justify-between lg:gap-10 lg:p-14">
        <Eyes className="gap-9 lg:gap-27.5" eyeClassName="h-23 w-11.5 lg:h-[min(20rem,40dvh)] lg:w-[min(10rem,20dvh)]" />
        <p className="hidden max-w-xl text-[3.5rem]/16 font-semibold lg:block">
          O agente que atende e agenda por você.
        </p>
      </section>
      <section className="flex flex-1 justify-center px-2 pb-8 lg:items-center lg:p-0">
        <Suspense>
          <LoginForm />
        </Suspense>
      </section>
    </main>
  );
}
