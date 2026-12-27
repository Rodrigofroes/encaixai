import { create } from "zustand";
import type { SessionUser } from "@/types/entities/userEntity";

interface SessionState {
  user: SessionUser | null;
  setUser: (user: SessionUser | null) => void;
}

/** Só na memória: os tokens ficam em cookies que o JavaScript não lê. */
export const useSession = create<SessionState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
}));
