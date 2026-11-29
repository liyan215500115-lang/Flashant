import Link from "next/link";
import { Logo } from "@/components/landing/logo";
import { SUPPORT_EMAIL } from "@/lib/legal/copy";
import { getTranslator } from "@/lib/locale.server";

const LINKS = [
  { href: "/privacy", key: "landing.footer.privacy" },
  { href: "/terms", key: "landing.footer.terms" },
  { href: "/acceptable-use", key: "landing.footer.acceptableUse" },
  { href: "/contact", key: "landing.footer.contact" },
] as const;

export async function SiteFooter({ copyright }: { copyright?: string }) {
  const { t } = await getTranslator();
  return (
    <footer className="py-10 px-6 border-t border-zinc-100 bg-white">
      <div className="max-w-6xl mx-auto flex flex-col items-center gap-4">
        <Logo size={22} />
        <nav aria-label={t("landing.footer.legalNav")} className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm text-zinc-600 hover:text-brand-700 underline-offset-4 hover:underline"
            >
              {t(link.key)}
            </Link>
          ))}
        </nav>
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="text-sm text-zinc-700 hover:text-brand-700"
        >
          {SUPPORT_EMAIL}
        </a>
        {copyright ? <p className="text-xs text-zinc-400">{copyright}</p> : null}
      </div>
    </footer>
  );
}
