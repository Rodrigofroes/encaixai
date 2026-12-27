"use client";

import { PlusIcon, ScissorsIcon } from "lucide-react";
import { useState } from "react";
import { ServiceCard } from "@/components/services/serviceCard";
import { ServiceDialog } from "@/components/services/serviceDialog";
import { AddCard } from "@/components/shared/addCard";
import { ConfirmDialog } from "@/components/shared/confirmDialog";
import { FilterTabs } from "@/components/shared/filterTabs";
import { PageHeader } from "@/components/shared/pageHeader";
import { CardsSkeleton, EmptyState, ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { useDialog } from "@/hooks/useDialog";
import { useServices } from "@/hooks/useService";
import type { Service } from "@/types/entities/serviceEntity";

const FILTERS = { all: "Todos", active: "Ativos", inactive: "Inativos" };
type Filter = keyof typeof FILTERS;

export function ServiceSection() {
  const { services, error, retry, reload, busyId, setActive } = useServices();
  const [filter, setFilter] = useState<Filter>("all");
  const editor = useDialog<Service>();
  const removal = useDialog<Service>();
  const visible = services?.filter((service) => filter === "all" || service.active === (filter === "active"));

  const addButton = (
    <Button onClick={() => editor.show()}>
      <PlusIcon data-icon="inline-start" />
      Novo serviço
    </Button>
  );

  return (
    <>
      <PageHeader title="Serviços" description="O agente oferece só o que está ativo.">
        {!!services?.length && (
          <>
            <FilterTabs label="Filtrar serviços" options={FILTERS} value={filter} onValueChange={setFilter} />
            {addButton}
          </>
        )}
      </PageHeader>

      {!visible ? (
        error ? <ErrorState message={error} onRetry={retry} /> : <CardsSkeleton />
      ) : !services?.length ? (
        <EmptyState
          icon={ScissorsIcon}
          title="Nenhum serviço cadastrado"
          description="Sem serviços, o agente não tem o que agendar."
        >
          {addButton}
        </EmptyState>
      ) : !visible.length ? (
        <EmptyState
          icon={ScissorsIcon}
          title={filter === "active" ? "Nenhum serviço ativo" : "Nenhum serviço inativo"}
          description={filter === "active" ? "O agente não tem o que oferecer." : "Todos os serviços estão sendo oferecidos."}
        />
      ) : (
        <div role="list" className="grid flex-1 auto-rows-fr gap-5 max-sm:auto-rows-auto sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((service) => (
            <ServiceCard
              key={service.id}
              service={service}
              busy={busyId === service.id}
              onActiveChange={(active) => (active ? void setActive(service, true) : removal.show(service))}
              onEdit={() => editor.show(service)}
            />
          ))}
          {filter !== "inactive" && (
            <div role="listitem" className="grid">
              <AddCard label="Adicionar serviço" onClick={() => editor.show()} />
            </div>
          )}
        </div>
      )}

      <ServiceDialog dialog={editor} onSaved={reload} />
      <ConfirmDialog
        open={removal.open}
        onOpenChange={removal.onOpenChange}
        title={`Desativar ${removal.item?.name}?`}
        description="O agente deixa de oferecer. Os agendamentos já marcados são mantidos, e você pode reativar quando quiser."
        confirmLabel="Desativar"
        onConfirm={async () => !!removal.item && setActive(removal.item, false)}
      />
    </>
  );
}
