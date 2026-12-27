import { KeyRoundIcon, PencilIcon, PowerIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { initials } from "@/lib/format";
import { ROLE_LABEL, type User } from "@/types/entities/userEntity";

interface UserRowProps {
  user: User;
  isMe: boolean;
  busy: boolean;
  onEdit: () => void;
  onPassword: () => void;
  onActiveChange: (active: boolean) => void;
}

export function UserRow({ user, isMe, busy, onEdit, onPassword, onActiveChange }: UserRowProps) {
  const { name, active } = user;
  return (
    <Card size="sm">
      <CardContent className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <Avatar className="size-14">
          <AvatarFallback>{initials(name)}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="min-w-0 text-lg font-semibold wrap-anywhere">{name}</h2>
            {isMe && (
              <Badge variant="secondary" dot>
                Você
              </Badge>
            )}
          </div>
          <p className="wrap-anywhere text-muted-foreground">{user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={user.role === "admin" ? "highlight" : "secondary"} dot>
            {ROLE_LABEL[user.role]}
          </Badge>
          <Badge variant={active ? "success" : "secondary"} dot>
            {active ? "Ativo" : "Inativo"}
          </Badge>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="secondary" aria-label={`Editar ${name}`} onClick={onEdit}>
            <PencilIcon data-icon="inline-start" />
            Editar
          </Button>
          <Button variant="secondary" size="icon" aria-label={`Trocar a senha de ${name}`} title="Trocar senha" onClick={onPassword}>
            <KeyRoundIcon />
          </Button>
          <Button
            variant={active ? "destructive" : "secondary"}
            size="icon"
            disabled={busy}
            aria-label={`${active ? "Desativar" : "Reativar"} ${name}`}
            title={active ? "Desativar" : "Reativar"}
            onClick={() => onActiveChange(!active)}
          >
            <PowerIcon />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
