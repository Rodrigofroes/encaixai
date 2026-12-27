import { Eyes } from "@/components/shared/eyes";
import { BRAND } from "@/lib/brand";

export function BrandMark() {
  return (
    <div className="flex items-center gap-3.5 pl-1">
      <span className="flex size-12 items-center justify-center rounded-lg bg-brand">
        <Eyes className="gap-2" eyeClassName="h-3.5 w-[0.4375rem]" />
      </span>
      <span className="flex flex-col">
        <span className="font-semibold">{BRAND.name}</span>
        <span className="text-xs text-muted-foreground">{BRAND.product}</span>
      </span>
    </div>
  );
}
