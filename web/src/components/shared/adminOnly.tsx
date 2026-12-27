"use client";

import { NoPermission } from "@/components/shared/states";
import { useSession } from "@/stores/session";

interface AdminOnlyProps {
  /** Título da tela para quem não tem acesso. */
  header?: React.ReactNode;
  children: React.ReactNode;
}

/** Só esconde a tela: quem protege os dados é a API. */
export function AdminOnly({ header, children }: AdminOnlyProps) {
  const role = useSession((state) => state.user?.role);
  if (role === "admin") return children;
  return (
    <>
      {header}
      <NoPermission />
    </>
  );
}
