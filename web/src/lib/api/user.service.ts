import { request } from "@/lib/api/client";
import type { NewUserValues } from "@/lib/validations/user";
import type { User } from "@/types/entities/userEntity";

export const userService = {
  list: () => request<User[]>({ url: "/users" }),
  create: (values: NewUserValues) => request<User>({ method: "POST", url: "/users", data: values }),
  update: (id: string, values: Partial<NewUserValues & { active: boolean }>) =>
    request<User>({ method: "PATCH", url: `/users/${id}`, data: values }),
  /** A API não apaga: o usuário fica inativo e sai de todos os aparelhos. */
  remove: (id: string) => request<void>({ method: "DELETE", url: `/users/${id}` }),
};
