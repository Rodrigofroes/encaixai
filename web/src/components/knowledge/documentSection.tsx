"use client";

import { BookOpenIcon, CircleXIcon } from "lucide-react";
import { useRef, useState } from "react";
import { DocumentRow } from "@/components/knowledge/documentRow";
import { DocumentSheet } from "@/components/knowledge/documentSheet";
import { Dropzone } from "@/components/knowledge/dropzone";
import { ConfirmDialog } from "@/components/shared/confirmDialog";
import { FilterTabs } from "@/components/shared/filterTabs";
import { PageHeader } from "@/components/shared/pageHeader";
import { Pager } from "@/components/shared/pager";
import { EmptyState, ErrorState, RowsSkeleton } from "@/components/shared/states";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { useDialog } from "@/hooks/useDialog";
import { useDocuments, useDocumentUpload } from "@/hooks/useDocument";
import type { KnowledgeDocument } from "@/types/entities/documentEntity";

const FILTERS = { all: "Todos", ready: "Prontos", failed: "Falhas" };
type Filter = keyof typeof FILTERS;

const EMPTY: Record<Filter, { title: string; description: string }> = {
  all: { title: "Nenhum arquivo enviado", description: "Sem arquivos, o agente só sabe de serviços e horários." },
  ready: { title: "Nenhum arquivo pronto", description: "Os arquivos aparecem aqui quando o agente passa a usá-los." },
  failed: { title: "Nenhuma falha", description: "Todos os arquivos foram lidos." },
};

export function DocumentSection() {
  const [filter, setFilter] = useState<Filter>("all");
  const { documents, meta, page, setPage, error, retry, reload, remove } = useDocuments(
    filter === "all" ? undefined : filter,
  );
  const upload = useDocumentUpload(() => void reload());
  const details = useDialog<KnowledgeDocument>();
  const removal = useDialog<KnowledgeDocument>();
  const picker = useRef<HTMLInputElement>(null);
  const openPicker = () => picker.current?.click();
  // A lista se atualiza sozinha: o detalhe mostra a versão mais nova do item aberto
  const opened = documents?.find((document) => document.id === details.item?.id) ?? details.item;

  return (
    <>
      <PageHeader title="Conhecimento" description="O que o agente sabe além de serviços e horários.">
        <FilterTabs
          label="Filtrar arquivos"
          options={FILTERS}
          value={filter}
          onValueChange={(value) => {
            setFilter(value);
            setPage(1);
          }}
        />
      </PageHeader>

      <Dropzone busy={upload.uploading} onOpenPicker={openPicker} onFiles={upload.choose} />
      <input
        ref={picker}
        type="file"
        accept=".md"
        aria-label="Arquivo de conhecimento"
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          // Limpo, para escolher o mesmo arquivo de novo depois de corrigir
          event.target.value = "";
          void upload.choose(files);
        }}
      />
      {upload.problem && (
        <Alert variant="destructive">
          <CircleXIcon aria-hidden />
          <AlertTitle>{upload.problem}</AlertTitle>
        </Alert>
      )}

      {!documents ? (
        error ? <ErrorState message={error} onRetry={retry} /> : <RowsSkeleton count={4} />
      ) : !documents.length ? (
        <EmptyState icon={BookOpenIcon} {...EMPTY[filter]} />
      ) : (
        <ul className="flex flex-col gap-3">
          {documents.map((document) => (
            <li key={document.id}>
              <DocumentRow
                document={document}
                onOpen={() => details.show(document)}
                onUpload={openPicker}
                onRemove={() => removal.show(document)}
              />
            </li>
          ))}
        </ul>
      )}
      <Pager meta={meta} page={page} onPageChange={setPage} />

      <DocumentSheet
        open={details.open}
        onOpenChange={details.onOpenChange}
        document={opened}
        onUpload={() => {
          details.onOpenChange(false);
          openPicker();
        }}
        onRemove={() => {
          details.onOpenChange(false);
          removal.show(opened);
        }}
      />
      <ConfirmDialog
        open={removal.open}
        onOpenChange={removal.onOpenChange}
        title={`Excluir ${removal.item?.filename}?`}
        description="O agente deixa de usar esse conteúdo na próxima mensagem. Não dá para desfazer."
        confirmLabel="Excluir"
        onConfirm={async () => !!removal.item && remove(removal.item)}
      />
      <ConfirmDialog
        open={!!upload.replacement}
        onOpenChange={(open) => !open && upload.cancelReplacement()}
        title="Substituir o arquivo?"
        description={`Já existe um arquivo com o nome ${upload.replacement?.name.toLowerCase() ?? ""}. O conteúdo anterior é apagado.`}
        confirmLabel="Substituir"
        onConfirm={upload.replace}
      />
    </>
  );
}
