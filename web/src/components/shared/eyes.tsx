import { cn } from "cn";

/** Marca do agente. O tamanho vem de quem usa. */
export function Eyes({ className, eyeClassName }: { className?: string; eyeClassName: string }) {
  return (
    <span aria-hidden className={cn("flex", className)}>
      <span className={cn("rounded-full bg-brand-foreground", eyeClassName)} />
      <span className={cn("rounded-full bg-brand-foreground", eyeClassName)} />
    </span>
  );
}
