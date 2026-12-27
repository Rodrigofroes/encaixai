import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Informe o email").pipe(z.email("Use um email válido")),
  password: z.string().min(1, "Informe a senha"),
});

export type LoginValues = z.infer<typeof loginSchema>;
