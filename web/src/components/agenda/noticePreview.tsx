import { MessageCircleIcon } from "lucide-react";

/** A mensagem que o cliente vai receber. */
export function NoticePreview({ text }: { text: string }) {
  return (
    <figure className="flex flex-col gap-2 rounded-xl bg-secondary px-5 py-4">
      <figcaption className="flex items-center gap-2 text-sm text-muted-foreground">
        <MessageCircleIcon aria-hidden className="size-4" />
        Mensagem que o cliente recebe
      </figcaption>
      <p className="wrap-anywhere">{text}</p>
    </figure>
  );
}
