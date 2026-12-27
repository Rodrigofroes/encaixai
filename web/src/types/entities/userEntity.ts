export const USER_ROLE = ["admin", "user"] as const;
export type UserRole = (typeof USER_ROLE)[number];

export const ROLE_LABEL: Record<UserRole, string> = { admin: "Administrador", user: "Usuário" };

/** Usuário logado, como em `GET /auth/me`. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

/** Como em `/users`, só para admin. A senha nunca vem. */
export interface User extends SessionUser {
  active: boolean;
  created_at: string;
  updated_at: string;
}
