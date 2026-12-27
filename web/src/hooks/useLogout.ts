"use client";

import { useState } from "react";
import { toast } from "sonner";
import { authService } from "@/lib/api/auth.service";
import { hardRedirect } from "@/lib/browser";

export function useLogout() {
  const [leaving, setLeaving] = useState(false);

  const logout = async (): Promise<boolean> => {
    setLeaving(true);
    const result = await authService.logout();
    if (result.success) {
      hardRedirect("/login");
      return true;
    }
    setLeaving(false);
    toast.error("Não foi possível sair", { description: result.details });
    return false;
  };

  return { logout, leaving };
}
