"use client";

import { PasswordField } from "@/components/shared/fields";
import { DialogForm } from "@/components/shared/formDialog";
import { FieldGroup } from "@/components/ui/field";
import { usePasswordForm } from "@/hooks/useUser";
import type { User } from "@/types/entities/userEntity";

export function PasswordForm({ user, onSaved }: { user: User; onSaved: () => void }) {
  const { form, change, isMe } = usePasswordForm(user);
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    if (await change(values)) onSaved();
  });

  return (
    <DialogForm
      title={isMe ? "Trocar a sua senha" : `Trocar a senha de ${user.name}`}
      description={
        isMe
          ? "Você sai de todos os aparelhos, inclusive deste, e entra de novo com a senha nova."
          : "A conta sai de todos os aparelhos. O próximo login usa a senha nova."
      }
      submitLabel="Trocar senha"
      submitting={isSubmitting}
      error={errors.root?.message}
      onSubmit={submit}
    >
      <FieldGroup>
        <PasswordField label="Nova senha" hint="De 6 a 128 caracteres." error={errors.password} {...form.register("password")} />
      </FieldGroup>
    </DialogForm>
  );
}
