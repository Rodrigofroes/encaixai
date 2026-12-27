import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PageMeta } from "@/types/api";

interface PagerProps {
  meta?: PageMeta;
  page: number;
  onPageChange: (page: number) => void;
}

/** Some quando tudo cabe em uma página. */
export function Pager({ meta, page, onPageChange }: PagerProps) {
  const pages = meta?.total_pages ?? 1;
  if (pages <= 1 && page === 1) return null;
  return (
    <nav aria-label="Páginas" className="flex items-center justify-between gap-3">
      <Button variant="secondary" size="icon-sm" aria-label="Página anterior" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        <ChevronLeftIcon />
      </Button>
      <span className="text-sm text-muted-foreground">
        Página {page} de {pages}
      </span>
      <Button variant="secondary" size="icon-sm" aria-label="Próxima página" disabled={page >= pages} onClick={() => onPageChange(page + 1)}>
        <ChevronRightIcon />
      </Button>
    </nav>
  );
}
