"use client";

import { LogOutIcon } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/layout/themeToggle";
import { BrandMark } from "@/components/shared/brandMark";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useLogout } from "@/hooks/useLogout";
import { initials } from "@/lib/format";
import { isActive, navigationFor } from "@/lib/navigation";
import { ROLE_LABEL, type SessionUser } from "@/types/entities/userEntity";

export function Sidebar({ user }: { user: SessionUser }) {
  const pathname = usePathname();
  const { logout, leaving } = useLogout();

  return (
    <aside className="sticky top-0 hidden h-dvh w-70 shrink-0 flex-col gap-6 border-r border-sidebar-border bg-sidebar px-4 pt-7 pb-5 text-sidebar-foreground lg:flex">
      <BrandMark />
      <nav aria-label="Principal" className="-mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1 py-1">
        {navigationFor(user.role).map(({ title, items }) => (
          <div key={title ?? "geral"} className="flex flex-col gap-1.5">
            {title && <h2 className="px-4 pt-4.5 pb-1.5 text-xs font-medium text-muted-foreground">{title}</h2>}
            {items.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-13 shrink-0 items-center gap-3.5 rounded-lg px-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-subtle-foreground hover:bg-sidebar-accent/50 [&_svg]:text-muted-foreground",
                  )}
                >
                  <Icon aria-hidden className="size-5" strokeWidth={1.75} />
                  {label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="flex flex-col gap-3">
        <ThemeToggle className="justify-start gap-3.5 px-4" />
        <div className="flex items-center gap-3 rounded-xl border bg-card py-3 pr-2 pl-3">
          <Avatar>
            <AvatarFallback>{initials(user.name)}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-medium">{user.name}</span>
            <span className="text-xs text-muted-foreground">{ROLE_LABEL[user.role]}</span>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Sair" disabled={leaving} onClick={logout}>
            {leaving ? <Spinner /> : <LogOutIcon />}
          </Button>
        </div>
      </div>
    </aside>
  );
}
