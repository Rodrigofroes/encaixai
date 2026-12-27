import { FileTextIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { DocumentStatusBadge, STATUS_VIEW } from "@/components/knowledge/documentStatus";
import { IconBox } from "@/components/shared/iconBox";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatBytes, formatMoment } from "@/lib/format";
import { failureReason, type KnowledgeDocument } from "@/types/entities/documentEntity";

interface DocumentRowProps {
  document: KnowledgeDocument;
  onOpen: () => void;
  onUpload: () => void;
  onRemove: () => void;
}

export function DocumentRow({ document, onOpen, onUpload, onRemove }: DocumentRowProps) {
  const { filename, status } = document;
  const failed = status === "failed";
  return (
    <Card size="sm">
      <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <IconBox variant={status === "ready" ? "default" : STATUS_VIEW[status].variant}>
          <FileTextIcon />
        </IconBox>
        <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
          <h2 className="text-lg font-semibold break-all">
            <button
              type="button"
              className="rounded-sm text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={onOpen}
            >
              {filename}
              <span className="sr-only">, ver detalhes</span>
            </button>
          </h2>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            {formatBytes(document.size_bytes)}
            {failed && ` · ${failureReason(document)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 max-sm:basis-full">
          <span className="text-sm text-muted-foreground">{formatMoment(document.updated_at)}</span>
          <DocumentStatusBadge status={status} />
          {failed && (
            <Button variant="secondary" size="sm" aria-label={`Enviar ${filename} de novo`} onClick={onUpload}>
              <UploadIcon data-icon="inline-start" />
              Enviar de novo
            </Button>
          )}
          <Button variant="ghost" size="icon" className="max-sm:ml-auto" aria-label={`Excluir ${filename}`} onClick={onRemove}>
            <Trash2Icon />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
