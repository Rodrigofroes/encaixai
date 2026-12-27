import { RefreshCwIcon, ShieldIcon, WifiOffIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  /** Próxima ação, normalmente um botão. */
  children?: React.ReactNode;
}

export function EmptyState({ icon: Icon, title, description, children }: EmptyStateProps) {
  return (
    <Card className="min-h-96 flex-1">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon aria-hidden />
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={2}>
            {title}
          </EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
        </EmptyHeader>
        {children && <EmptyContent>{children}</EmptyContent>}
      </Empty>
    </Card>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-1 flex-col">
      <EmptyState icon={WifiOffIcon} title="Não foi possível carregar" description={message}>
        <Button onClick={onRetry}>
          <RefreshCwIcon data-icon="inline-start" />
          Tentar de novo
        </Button>
      </EmptyState>
    </div>
  );
}

export function NoPermission() {
  return (
    <EmptyState
      icon={ShieldIcon}
      title="Só administradores entram aqui"
      description="Peça acesso a quem administra o painel."
    />
  );
}

/** Cartões vazios enquanto a lista carrega. */
export function CardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role="status" className="grid flex-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
      <span className="sr-only">Carregando</span>
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} aria-hidden>
          <CardHeader className="flex items-center justify-between">
            <Skeleton className="size-13" />
            <Skeleton className="h-8 w-14 rounded-full" />
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-5" />
          </CardContent>
          <CardFooter className="border-0">
            <Skeleton className="h-13 flex-1" />
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}

/** Linhas vazias enquanto a lista carrega. */
export function RowsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role="status" className="flex flex-1 flex-col gap-3">
      <span className="sr-only">Carregando</span>
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} size="sm" aria-hidden>
          <CardContent className="flex items-center gap-4">
            <Skeleton className="size-13" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
