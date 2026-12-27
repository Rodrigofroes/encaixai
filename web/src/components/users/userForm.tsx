"use client";

import { MailIcon, UserIcon } from "lucide-react";
import { Controller } from "react-hook-form";
import { PasswordField, TextField } from "@/components/shared/fields";
import { FilterTabs } from "@/components/shared/filterTabs";
import { DialogForm } from "@/components/shared/formDialog";
import { Field, FieldDescription, FieldGroup, FieldTitle } from "@/components/ui/field";
import { useUserForm } from "@/hooks/useUser";
import { ROLE_LABEL, type User, type UserRole } from "@/types/entities/userEntity";

const ROLES: Record<UserRole, string> = { user: ROLE_LABEL.user, admin: ROLE_LABEL.admin };

export function UserForm({ user, onSaved }: { user?: User; onSaved: () => void }) {
  const { form, create, update } = useUserForm(user);
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    if (await (user ? update(user, values) : create(values))) onSaved();
  });

  return (
    <DialogForm
      title={user ? "Editar usuário" : "Novo usuário"}
      submitLabel={user ? "Salvar usuário" : "Criar usuário"}
      submitting={isSubmitting}
      error={errors.root?.message}
      onSubmit={submit}
    >
      <FieldGroup>
        <TextField label="Nome" icon={UserIcon} autoComplete="off" error={errors.name} {...form.register("name")} />
        <TextField label="Email" icon={MailIcon} type="email" autoComplete="off" error={errors.email} {...form.register("email")} />
        {!user && (
          <PasswordField label="Senha" hint="De 6 a 128 caracteres." error={errors.password} {...form.register("password")} />
        )}
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => (
            <Field>
              <FieldTitle>Perfil</FieldTitle>
              <FilterTabs label="Perfil" options={ROLES} value={field.value} onValueChange={field.onChange} />
              <FieldDescription>Só o administrador gerencia usuários e senhas.</FieldDescription>
            </Field>
          )}
        />
      </FieldGroup>
    </DialogForm>
  );
}
