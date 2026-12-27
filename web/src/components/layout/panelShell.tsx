"use client";

import { BottomBar } from "@/components/layout/bottomBar";
import { Sidebar } from "@/components/layout/sidebar";
import { WhatsappBanner } from "@/components/layout/whatsappBanner";
import { BrandMark } from "@/components/shared/brandMark";
import { CardsSkeleton, ErrorState } from "@/components/shared/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useSessionGate } from "@/hooks/useSessionGate";

function LoadingShell() {
  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-70 shrink-0 flex-col gap-8 border-r border-sidebar-border bg-sidebar px-4 pt-7 lg:flex">
        <BrandMark />
        <div aria-hidden className="flex flex-col gap-1.5">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-13" />
          ))}
        </div>
      </aside>
      <main className="flex flex-1 flex-col gap-7 px-5 py-8 lg:p-9">
        <Skeleton aria-hidden className="h-13 w-56" />
        <CardsSkeleton />
      </main>
    </div>
  );
}

/** As telas só são montadas depois que a API confirma quem está logado. */
export function PanelShell({ children }: { children: React.ReactNode }) {
  const { user, error, retry } = useSessionGate();

  if (error) {
    return (
      <main className="flex min-h-dvh flex-col p-5 lg:p-9">
        <ErrorState message={error} onRetry={retry} />
      </main>
    );
  }
  if (!user) return <LoadingShell />;
  return (
    <div className="flex min-h-dvh">
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-lg bg-primary font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-5 focus:py-3"
      >
        Pular para o conteúdo
      </a>
      <Sidebar user={user} />
      <main
        id="conteudo"
        tabIndex={-1}
        className="flex min-w-0 flex-1 flex-col gap-7 px-5 pt-8 pb-32 outline-none lg:p-9"
      >
        <WhatsappBanner />
        {children}
      </main>
      <BottomBar role={user.role} />
    </div>
  );
}
