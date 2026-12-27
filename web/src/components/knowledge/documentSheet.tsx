"use client";

import { BookOpenIcon, CalendarIcon, CircleXIcon, FileTextIcon, InfoIcon, RefreshCwIcon, Trash2Icon, UploadIcon, type LucideIcon } from "lucide-react";
import { useCallback } from "react";
import { DocumentStatusBadge } from "@/components/knowledge/documentStatus";
import { IconBox } from "@/components/shared/iconBox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useResource } from "@/hooks/useResource";
import { documentService } from "@/lib/api/document.service";
import { formatBytes, formatDateTime } from "@/lib/format";
import { failureReason, type KnowledgeDocument } from "@/types/entities/documentEntity";

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <IconBox>
        <Icon />
      </IconBox>
      <div className="flex min-w-0 flex-col gap-0.5">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="text-lg font-semibold">{children}</dd>
      </div>
    </div>
  );
}

/** Montado de novo quando a situação muda (`key`), porque a quantidade de trechos só existe no detalhe. */
function ChunkCount({ id }: { id: string }) {
  const { data, error } = useResource(useCallback(() => documentService.get(id), [id]));
  return data ? data.chunks : error ? "Não foi possível consultar" : "Consultando...";
}

interface DocumentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document?: KnowledgeDocument;
  onUpload: () => void;
  onRemove: () => void;
}

export function DocumentSheet({ open, onOpenChange, document, onUpload, onRemove }: DocumentSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        {document && (
          <>
            <SheetHeader>
              <SheetTitle className="pr-12 break-all">{document.filename}</SheetTitle>
              <div className="pt-3">
                <DocumentStatusBadge status={document.status} />
              </div>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6">
              <Separator />
              <dl className="flex flex-col gap-5">
                <Fact icon={FileTextIcon} label="Tamanho">{formatBytes(document.size_bytes)}</Fact>
                <Fact icon={BookOpenIcon} label="Trechos que o agente consulta">
                  <ChunkCount key={document.updated_at + document.status} id={document.id} />
                </Fact>
                <Fact icon={CalendarIcon} label="Enviado em">{formatDateTime(document.created_at)}</Fact>
                <Fact icon={RefreshCwIcon} label="Atualizado em">{formatDateTime(document.updated_at)}</Fact>
              </dl>
              {document.status === "failed" ? (
                <Alert variant="destructive" role="note">
                  <CircleXIcon aria-hidden />
                  <AlertTitle>O agente não usa este arquivo</AlertTitle>
                  <AlertDescription className="wrap-anywhere">{failureReason(document)}</AlertDescription>
                </Alert>
              ) : (
                <Alert variant="info" role="note">
                  <InfoIcon aria-hidden />
                  <AlertTitle>Para mudar o conteúdo</AlertTitle>
                  <AlertDescription>Envie um arquivo com o mesmo nome.</AlertDescription>
                </Alert>
              )}
            </div>
            <SheetFooter>
              <Button variant="secondary" onClick={onUpload}>
                <UploadIcon data-icon="inline-start" />
                Enviar nova versão
              </Button>
              <Button variant="destructive" onClick={onRemove}>
                <Trash2Icon data-icon="inline-start" />
                Excluir arquivo
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
