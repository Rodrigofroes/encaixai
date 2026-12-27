import { PencilIcon, ScissorsIcon } from "lucide-react";
import { IconBox } from "@/components/shared/iconBox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { formatPrice } from "@/lib/format";
import type { Service } from "@/types/entities/serviceEntity";

interface ServiceCardProps {
  service: Service;
  busy: boolean;
  onActiveChange: (active: boolean) => void;
  onEdit: () => void;
}

export function ServiceCard({ service, busy, onActiveChange, onEdit }: ServiceCardProps) {
  const { name, description, active } = service;
  return (
    <Card role="listitem" aria-label={name}>
      {/* No celular, o nome fica na linha da chave e o ícone sai */}
      <CardContent className="flex flex-1 flex-wrap content-start items-center gap-x-4 gap-y-1.5">
        <IconBox className="order-1 mb-3.5 max-sm:hidden">
          <ScissorsIcon />
        </IconBox>
        <div className="order-2 ml-auto flex items-center gap-3 sm:mb-3.5">
          {!active && <Badge variant="secondary">Inativo</Badge>}
          <Switch aria-label={`Oferecer ${name}`} checked={active} disabled={busy} onCheckedChange={onActiveChange} />
        </div>
        <h2 className="order-1 min-w-0 flex-1 text-lg font-semibold wrap-break-word sm:order-3 sm:basis-full sm:text-2xl">
          {name}
        </h2>
        {description && (
          <p className="order-3 line-clamp-2 basis-full text-muted-foreground sm:line-clamp-3">{description}</p>
        )}
      </CardContent>
      <CardContent className="flex flex-col gap-6">
        <dl className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <dt className="text-xs text-muted-foreground">Preço</dt>
            <dd className="text-lg font-semibold sm:text-2xl">
              {service.price_cents === null ? "Sem preço" : formatPrice(service.price_cents)}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-xs text-muted-foreground">Duração</dt>
            <dd className="text-lg font-semibold sm:text-2xl">{service.duration_minutes} min</dd>
          </div>
        </dl>
        <Button variant="secondary" aria-label={`Editar ${name}`} onClick={onEdit}>
          <PencilIcon data-icon="inline-start" />
          Editar
        </Button>
      </CardContent>
    </Card>
  );
}
