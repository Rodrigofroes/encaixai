"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      className={className}
      onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}
    >
      {/* O servidor não sabe o tema: o CSS escolhe o texto */}
      <SunIcon data-icon="inline-start" className="hidden dark:block" />
      <MoonIcon data-icon="inline-start" className="dark:hidden" />
      <span className="hidden dark:inline">Tema claro</span>
      <span className="dark:hidden">Tema escuro</span>
    </Button>
  );
}
