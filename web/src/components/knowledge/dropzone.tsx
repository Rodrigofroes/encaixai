"use client";

import { UploadIcon } from "lucide-react";
import { useState } from "react";
import { IconBox } from "@/components/shared/iconBox";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "cn";

interface DropzoneProps {
  busy: boolean;
  onOpenPicker: () => void;
  onFiles: (files: File[]) => void;
}

export function Dropzone({ busy, onOpenPicker, onFiles }: DropzoneProps) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onOpenPicker}
      onDragOver={(event) => {
        // Sem isto, o navegador abre o arquivo no lugar do painel
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onFiles(Array.from(event.dataTransfer.files));
      }}
      className={cn(
        "flex min-h-56 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-highlight-text bg-highlight-soft p-6 text-center transition-colors outline-none hover:bg-highlight/25 focus-visible:ring-3 focus-visible:ring-ring/50",
        over && "bg-highlight/35",
      )}
    >
      <IconBox variant="highlight" className="size-18 rounded-2xl [&_svg]:size-7">
        {busy ? <Spinner /> : <UploadIcon />}
      </IconBox>
      <span className="flex flex-col gap-1">
        <span className="text-2xl font-semibold text-balance">
          {busy ? "Enviando..." : "Arraste um arquivo .md ou clique para escolher"}
        </span>
        <span className="text-base text-muted-foreground">
          Até 512 KB. Um arquivo com o mesmo nome substitui o anterior.
        </span>
      </span>
    </button>
  );
}
