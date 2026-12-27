import { Badge } from "@/components/ui/badge";
import type { DocumentStatus } from "@/types/entities/documentEntity";

export const STATUS_VIEW = {
  pending: { label: "Na fila", variant: "warning" },
  processing: { label: "Processando", variant: "warning" },
  ready: { label: "Pronto", variant: "success" },
  failed: { label: "Falhou", variant: "destructive" },
} as const satisfies Record<DocumentStatus, { label: string; variant: string }>;

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const { label, variant } = STATUS_VIEW[status];
  return (
    <Badge variant={variant} dot>
      {label}
    </Badge>
  );
}
