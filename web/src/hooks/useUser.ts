"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useResource } from "@/hooks/useResource";
import { userService } from "@/lib/api/user.service";
import { hardRedirect } from "@/lib/browser";
import { changes, showFailure } from "@/lib/forms";
import {
  editUserSchema,
  newUserSchema,
  passwordSchema,
  type NewUserValues,
  type PasswordValues,
  type UserValues,
} from "@/lib/validations/user";
import { useSession } from "@/stores/session";
import type { User } from "@/types/entities/userEntity";

const EMPTY_VALUES: NewUserValues = { name: "", email: "", password: "", role: "user" };

export function useUsers() {
  const me = useSession((state) => state.user);
  const { data: users, error, reload, retry } = useResource(userService.list);
  const [busyId, setBusyId] = useState<string | null>(null);

  const setActive = async (user: User, active: boolean): Promise<boolean> => {
    setBusyId(user.id);
    const result = active ? await userService.update(user.id, { active }) : await userService.remove(user.id);
    if (result.success) {
      // A API já encerrou a própria sessão
      if (!active && user.id === me?.id) hardRedirect("/login");
      else {
        toast.success(active ? `${user.name} pode entrar de novo` : `${user.name} não entra mais no painel`);
        await reload();
      }
    } else {
      toast.error(active ? "Não foi possível reativar" : "Não foi possível desativar", { description: result.details });
    }
    setBusyId(null);
    return result.success;
  };

  return { users, me, error, retry, reload, busyId, setActive };
}

/** Cadastro (com senha) e edição (sem ela). Os dois devolvem `true` quando salvou. */
export function useUserForm(user?: User) {
  const { user: me, setUser } = useSession();
  const form = useForm<NewUserValues>({
    resolver: zodResolver(user ? editUserSchema : newUserSchema),
    defaultValues: user ? { ...EMPTY_VALUES, name: user.name, email: user.email, role: user.role } : EMPTY_VALUES,
  });

  const create = async (values: NewUserValues): Promise<boolean> => {
    const result = await userService.create(values);
    if (result.success) toast.success(`${result.data.name} já pode entrar`);
    else showFailure(form, result, "email");
    return result.success;
  };

  const update = async (current: User, { name, email, role }: UserValues): Promise<boolean> => {
    const changed = changes<UserValues>(current, { name, email, role });
    if (!Object.keys(changed).length) return true;
    const result = await userService.update(current.id, changed);
    if (result.success) {
      toast.success("Usuário atualizado");
      const { data } = result;
      if (data.id === me?.id) setUser({ id: data.id, name: data.name, email: data.email, role: data.role });
    } else {
      // O outro conflito é o último administrador, que não é problema do email
      showFailure(form, result, /email/i.test(result.details) ? "email" : undefined);
    }
    return result.success;
  };

  return { form, create, update };
}

export function usePasswordForm(user: User) {
  const isMe = useSession((state) => state.user?.id === user.id);
  const form = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { password: "" } });

  const change = async ({ password }: PasswordValues): Promise<boolean> => {
    const result = await userService.update(user.id, { password });
    if (!result.success) {
      showFailure(form, result);
      return false;
    }
    if (isMe) hardRedirect("/login");
    else toast.success(`Senha de ${user.name} trocada`);
    return true;
  };

  return { form, change, isMe };
}
