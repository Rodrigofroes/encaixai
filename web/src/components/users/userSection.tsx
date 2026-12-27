"use client";

import { InfoIcon, PlusIcon } from "lucide-react";
import { AdminOnly } from "@/components/shared/adminOnly";
import { ConfirmDialog } from "@/components/shared/confirmDialog";
import { FormDialog } from "@/components/shared/formDialog";
import { PageHeader } from "@/components/shared/pageHeader";
import { ErrorState, RowsSkeleton } from "@/components/shared/states";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordForm } from "@/components/users/passwordForm";
import { UserForm } from "@/components/users/userForm";
import { UserRow } from "@/components/users/userRow";
import { useDialog } from "@/hooks/useDialog";
import { useUsers } from "@/hooks/useUser";
import type { User } from "@/types/entities/userEntity";

const HEADER = { title: "Usuários", description: "Quem pode entrar neste painel." };

function UserList() {
  const { users, me, error, retry, reload, busyId, setActive } = useUsers();
  const editor = useDialog<User>();
  const password = useDialog<User>();
  const removal = useDialog<User>();

  return (
    <>
      <PageHeader {...HEADER}>
        {users && (
          <Button onClick={() => editor.show()}>
            <PlusIcon data-icon="inline-start" />
            Novo usuário
          </Button>
        )}
      </PageHeader>

      {!users ? (
        error ? <ErrorState message={error} onRetry={retry} /> : <RowsSkeleton count={5} />
      ) : (
        <>
          <ul className="flex flex-1 flex-col gap-3">
            {users.map((user) => (
              <li key={user.id}>
                <UserRow
                  user={user}
                  isMe={user.id === me?.id}
                  busy={busyId === user.id}
                  onEdit={() => editor.show(user)}
                  onPassword={() => password.show(user)}
                  onActiveChange={(active) => (active ? void setActive(user, true) : removal.show(user))}
                />
              </li>
            ))}
          </ul>
          <Alert variant="info" role="note">
            <InfoIcon aria-hidden />
            <AlertTitle>Administradores gerenciam usuários. Os demais cuidam de todas as outras telas.</AlertTitle>
          </Alert>
        </>
      )}

      <FormDialog open={editor.open} onOpenChange={editor.onOpenChange}>
        <UserForm
          key={editor.turn}
          user={editor.item}
          onSaved={() => {
            editor.onOpenChange(false);
            void reload();
          }}
        />
      </FormDialog>
      <FormDialog open={password.open} onOpenChange={password.onOpenChange}>
        {password.item && (
          <PasswordForm key={password.turn} user={password.item} onSaved={() => password.onOpenChange(false)} />
        )}
      </FormDialog>
      <ConfirmDialog
        open={removal.open}
        onOpenChange={removal.onOpenChange}
        title={removal.item?.id === me?.id ? "Desativar a sua conta?" : `Desativar ${removal.item?.name}?`}
        description={
          removal.item?.id === me?.id
            ? "Você sai agora e só volta a entrar se outro administrador reativar."
            : "A conta sai de todos os aparelhos e não entra mais. Você pode reativar quando quiser."
        }
        confirmLabel="Desativar"
        onConfirm={async () => !!removal.item && setActive(removal.item, false)}
      />
    </>
  );
}

export function UserSection() {
  return (
    <AdminOnly header={<PageHeader {...HEADER} />}>
      <UserList />
    </AdminOnly>
  );
}
