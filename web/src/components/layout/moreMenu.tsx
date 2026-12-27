"use client";

import { ChevronRightIcon, LogOutIcon } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/layout/themeToggle";
import { IconBox } from "@/components/shared/iconBox";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useLogout } from "@/hooks/useLogout";
import { navigationFor } from "@/lib/navigation";
import { useSession } from "@/stores/session";

export function MoreMenu() {
  const role = useSession((state) => state.user?.role ?? "user");
  const { logout, leaving } = useLogout();
  const items = navigationFor(role).flatMap((group) => group.items.filter((item) => !item.primary));

  return (
    <>
      <ul className="flex flex-col gap-2.5">
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex items-center gap-4 rounded-xl border bg-card p-2.5 pr-5 font-semibold outline-none hover:bg-popover focus-visible:ring-3 focus-visible:ring-ring"
            >
              <IconBox>
                <Icon strokeWidth={1.75} />
              </IconBox>
              <span className="flex-1">{label}</span>
              <ChevronRightIcon aria-hidden className="size-5 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-2.5">
        <ThemeToggle />
        <Button variant="destructive" disabled={leaving} onClick={logout}>
          {leaving ? <Spinner data-icon="inline-start" /> : <LogOutIcon data-icon="inline-start" />}
          Sair
        </Button>
      </div>
    </>
  );
}
