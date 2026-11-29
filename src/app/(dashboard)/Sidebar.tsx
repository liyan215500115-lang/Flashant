"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  Sparkles,
  FolderOpen,
  Settings,
  LogOut,
  Package,
  CreditCard,
  ChevronUp,
  Menu,
  X,
} from "lucide-react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/landing/logo";
import { useT } from "@/components/i18n-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: session } = useSession();
  const user = session?.user as { name?: string; role?: string; image?: string | null } | undefined;
  const { t } = useT();

  const navGroups = [
    {
      label: t("sidebar.production"),
      items: [
        { href: "/dashboard", label: t("sidebar.dashboard"), icon: LayoutDashboard },
        { href: "/studio", label: t("sidebar.studio"), icon: Sparkles },
        { href: "/projects", label: t("sidebar.products"), icon: Package },
      ],
    },
    {
      label: t("sidebar.assets"),
      items: [
        { href: "/assets", label: t("sidebar.assetsCenter"), icon: FolderOpen },
      ],
    },
    {
      label: t("sidebar.management"),
      items: [
        { href: "/settings", label: t("sidebar.settings"), icon: Settings },
      ],
    },
  ];

  const flatItems = navGroups.flatMap((group) => group.items);

  return (
    <>
    <div className="md:hidden fixed top-0 inset-x-0 z-40 border-b border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900">
      <div className="flex items-center justify-between px-4 h-14">
        <Link href="/" className="inline-block">
          <Logo size={22} />
        </Link>
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="mobile-app-nav"
          className="inline-flex items-center justify-center w-9 h-9 rounded-md text-zinc-600 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
          onClick={() => setMobileOpen((open) => !open)}
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>
      {mobileOpen && (
        <nav id="mobile-app-nav" data-testid="mobile-app-nav" className="px-3 pb-3 flex flex-col gap-1">
          {flatItems.map((item) => {
            const Icon = item.icon;
            return (
            <a
              key={item.href}
              href={item.href}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <Icon size={16} strokeWidth={1.5} />
              <span>{item.label}</span>
            </a>
            );
          })}
        </nav>
      )}
    </div>
    <aside className="hidden md:flex flex-col h-screen flex-shrink-0 w-[232px] bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-700/60">
      {/* Brand */}
      <div className="px-4 pt-5 pb-4">
        <Link href="/" className="inline-block">
          <Logo size={26} showTagline tagline={t("sidebar.tagline")} />
        </Link>
      </div>

      {/* Navigation */}
      <nav className="px-3 flex flex-col gap-0.5 flex-1 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.label} className="mb-3">
            <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              {group.label}
            </div>
            {group.items.map((item) => {
              const active =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={`group/nav relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                    active
                      ? "bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300"
                      : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-800"
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-brand-600" />
                  )}
                  <Icon size={16} strokeWidth={1.5} className="transition-transform duration-200 group-hover/nav:scale-110" />
                  <span>{item.label}</span>
                </a>
              );
            })}
          </div>
        ))}

      </nav>

      {/* Utility bar */}
      <div className="px-3 pb-2">
        <ThemeToggle />
      </div>

      {/* User footer */}
      <div className="border-t border-zinc-200/80 dark:border-zinc-700/80">
        <DropdownMenu>
          <DropdownMenuTrigger className="w-full flex items-center gap-2.5 p-3 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors rounded-none">
            <Avatar className="w-7 h-7">
              {user?.image ? (
                <AvatarImage src={user.image} alt={user?.name || ""} />
              ) : null}
              <AvatarFallback className="text-xs bg-brand-900 text-white dark:bg-brand-700">
                {user?.name?.charAt(0)?.toUpperCase() || "U"}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0 text-left">
              <div className="text-xs font-medium truncate text-zinc-700 dark:text-zinc-300">
                {user?.name || "User"}
              </div>
              <div className="text-[10px] text-zinc-400 dark:text-zinc-500">
                {user?.role === "admin" ? t("sidebar.admin") : t("sidebar.operator")}
              </div>
            </div>
            <ChevronUp size={12} className="text-zinc-400 shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={8}>
            <DropdownMenuItem onClick={() => { window.location.assign("/settings"); }}>
              <Settings size={14} />
              {t("sidebar.settings")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => { window.location.assign("/settings/billing"); }}>
              <CreditCard size={14} />
              {t("settings.billing")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
              <LogOut size={14} />
              {t("sidebar.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
    </>
  );
}
