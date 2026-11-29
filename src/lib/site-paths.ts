import { normalizePathname } from "@/lib/legal/paths";

/** Official-site pricing CTA. Logged-out visitors sign up; logged-in visitors open billing. */
export function officialPricingHref(loggedIn: boolean): "/register" | "/settings/billing" {
  return loggedIn ? "/settings/billing" : "/register";
}

const PLAN_ENTRY_PATHS = new Set(["/pricing", "/billing", "/account"]);

/** Pricing, billing, and account aliases follow the signed-in state. */
export function isPlanEntryPath(pathname: string): boolean {
  return PLAN_ENTRY_PATHS.has(normalizePathname(pathname));
}

/**
 * Broken paths whose destination does not depend on a session.
 * `/projects/:id/details` is the retired detail generator.
 */
export function sessionFreeLegacyDestination(pathname: string): string | null {
  const path = normalizePathname(pathname);
  const details = path.match(/^\/projects\/([^/]+)\/details$/);
  if (details?.[1]) return `/projects/${details[1]}`;
  if (path === "/signup" || path === "/sign-up") return "/register";
  return null;
}
