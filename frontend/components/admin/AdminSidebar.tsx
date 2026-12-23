"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Users,
  FileText,
  PenTool,
  Activity,
  ArrowLeft,
  Eraser,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface NavSection {
  title: string;
  items: AdminNavItem[];
}

const navSections: NavSection[] = [
  {
    title: "Overview",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard },
    ],
  },
  {
    title: "Data",
    items: [
      { href: "/admin/users", label: "Users", icon: Users },
      { href: "/admin/documents", label: "Documents", icon: FileText },
      { href: "/admin/content", label: "Content", icon: PenTool },
      { href: "/admin/data-deletion", label: "Data deletion", icon: Eraser },
    ],
  },
  {
    title: "Infrastructure",
    items: [
      { href: "/admin/system", label: "System health", icon: Activity },
    ],
  },
];

export const adminNavItems: AdminNavItem[] = navSections.flatMap((s) => s.items);

export function isAdminNavActive(pathname: string | null, href: string): boolean {
  return pathname === href || (href !== "/admin" && Boolean(pathname?.startsWith(href)));
}

const rowClass =
  "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors duration-150 ease-out-editorial focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted";

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden h-full w-60 shrink-0 flex-col border-r border-border bg-card md:flex">
      <div className="flex h-14 items-center border-b border-border px-5">
        <span className="text-sm font-medium text-foreground">Admin</span>
      </div>

      <nav aria-label="Admin" className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
        {navSections.map((section) => (
          <div key={section.title} className="flex flex-col gap-1">
            <p className="px-2.5 pb-1 text-xs font-medium text-ink-muted">{section.title}</p>
            {section.items.map((item) => {
              const isActive = isAdminNavActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    rowClass,
                    isActive
                      ? "bg-selection font-medium text-foreground"
                      : "text-ink-soft hover:bg-muted hover:text-foreground",
                  )}
                >
                  <item.icon className={cn("size-4 shrink-0", isActive ? "text-primary" : "text-ink-muted")} aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        <Link href="/" className={cn(rowClass, "text-ink-soft hover:bg-muted hover:text-foreground")}>
          <ArrowLeft className="size-4 shrink-0 text-ink-muted" aria-hidden />
          Back to app
        </Link>
      </div>
    </aside>
  );
}
