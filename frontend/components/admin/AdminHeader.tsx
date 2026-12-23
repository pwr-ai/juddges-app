"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { UserAvatar } from "@/lib/styles/components";
import { cn } from "@/lib/utils";
import { adminNavItems, isAdminNavActive } from "./AdminSidebar";

const pageTitles: Record<string, string> = {
  "/admin": "Overview",
  "/admin/users": "Users",
  "/admin/documents": "Documents",
  "/admin/content": "Content",
  "/admin/data-deletion": "Data deletion",
  "/admin/system": "System health",
};

export function AdminHeader() {
  const pathname = usePathname() || "/admin";
  const { user } = useAuth();
  const title = pageTitles[pathname] || "Admin";

  return (
    <header className="shrink-0 border-b border-border bg-card">
      <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <Link
            href="/"
            aria-label="Back to app"
            className="-ml-2 flex size-11 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-muted hover:text-foreground active:bg-muted md:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </Link>
          <span className="text-ink-muted">Admin</span>
          <span aria-hidden className="text-ink-muted">/</span>
          <span className="truncate font-medium text-foreground">{title}</span>
        </div>
        <div className="flex min-w-0 items-center gap-3">
          <span className="hidden truncate text-sm text-ink-soft sm:inline">{user?.email}</span>
          <UserAvatar size="sm" />
        </div>
      </div>

      <nav aria-label="Admin sections" className="-mb-px flex gap-1 overflow-x-auto px-2 md:hidden">
        {adminNavItems.map((item) => {
          const isActive = isAdminNavActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex h-11 shrink-0 items-center border-b-2 px-3 text-sm transition-colors",
                isActive
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-ink-soft hover:text-foreground active:text-foreground",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
