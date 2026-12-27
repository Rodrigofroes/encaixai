import { PlusIcon } from "lucide-react";
import { IconBox } from "@/components/shared/iconBox";

/** Cartão tracejado no fim da grade. */
export function AddCard({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-40 flex-col items-center justify-center gap-4 rounded-2xl border border-dashed text-base font-medium transition-colors outline-none hover:bg-card focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <IconBox>
        <PlusIcon />
      </IconBox>
      {label}
    </button>
  );
}
