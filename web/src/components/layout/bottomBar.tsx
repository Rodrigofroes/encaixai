"use client";

import { MenuIcon } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActive, navigationFor } from "@/lib/navigation";
import type { UserRole } from "@/types/entities/userEntity";

export function BottomBar({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const primary = navigationFor(role).flatMap(({ items }) => items.filter((item) => item.primary));
  const current = primary.find(({ href }) => isActive(pathname, href))?.href ?? "/mais";

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 flex gap-1 rounded-t-2xl border-t bg-card px-2.5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      {[...primary, { href: "/mais", label: "Mais", icon: MenuIcon }].map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={current === href ? "page" : undefined}
          className={cn(
            "flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[1.125rem] text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring",
            current === href ? "bg-secondary text-foreground" : "text-muted-foreground",
          )}
        >
          <Icon aria-hidden className="size-6" strokeWidth={1.75} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
