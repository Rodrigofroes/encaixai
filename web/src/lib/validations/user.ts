import { z } from "zod";
import { USER_ROLE } from "@/types/entities/userEntity";

// Sem ajustes no texto: espaços fazem parte da senha
const password = z.string().min(6, "Use ao menos 6 caracteres").max(128, "Use até 128 caracteres");

const userSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(100, "Use até 100 caracteres"),
  email: z.string().trim().toLowerCase().min(1, "Informe o email").pipe(z.email("Use um email válido").max(254)),
  role: z.enum(USER_ROLE),
});
export const newUserSchema = userSchema.extend({ password });
/** A edição não mostra a senha: ela tem janela própria. */
export const editUserSchema = userSchema.extend({ password: z.literal("") });
export const passwordSchema = z.object({ password });

export type UserValues = z.output<typeof userSchema>;
export type NewUserValues = z.output<typeof newUserSchema>;
export type PasswordValues = z.output<typeof passwordSchema>;
