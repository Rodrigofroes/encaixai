import { request } from "@/lib/api/client";
import type { LoginValues } from "@/lib/validations/login";
import type { SessionUser } from "@/types/entities/userEntity";

export const authService = {
  login: (values: LoginValues) => request<SessionUser>({ method: "POST", url: "/auth/login", data: values }),
  logout: () => request<void>({ method: "POST", url: "/auth/logout" }),
  me: () => request<SessionUser>({ url: "/auth/me" }),
};
