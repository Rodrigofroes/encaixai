import { CompassIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/states";
import { buttonVariants } from "@/components/ui/button";
import { HOME } from "@/lib/redirect";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col p-5 lg:p-9">
      <EmptyState icon={CompassIcon} title="Página não encontrada" description="O endereço não existe neste painel.">
        <Link href={HOME} className={buttonVariants()}>
          Ir para Conversas
        </Link>
      </EmptyState>
    </main>
  );
}
