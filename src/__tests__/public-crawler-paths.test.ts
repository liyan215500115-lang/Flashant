import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { SITE_URL } from "@/lib/legal/copy";
import { PUBLIC_INDEXABLE_PATHS } from "@/lib/legal/paths";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => null),
}));

vi.mock("@/lib/db", () => ({
  db: {},
}));

import { auth } from "@/lib/auth";
import { proxy } from "@/proxy";

const PUBLIC_PATHS = [
  "/robots.txt",
  "/sitemap.xml",
  "/",
  "/privacy",
  "/terms",
  "/acceptable-use",
  "/contact",
  "/privacy/",
  "/aup",
  "/forgot-password",
  "/reset-password",
  "/login",
  "/register",
];

function requestFor(pathname: string) {
  return new NextRequest(new URL(pathname, SITE_URL));
}

function loginCallback(response: Response) {
  const location = response.headers.get("location");
  if (!location) return null;
  const url = new URL(location, SITE_URL);
  if (url.pathname !== "/login") return null;
  return url.searchParams.get("callbackUrl");
}

describe("public crawler and legal paths", () => {
  it("does not redirect robots.txt, sitemap.xml, or legal pages to login", async () => {
    for (const pathname of PUBLIC_PATHS) {
      const response = await proxy(requestFor(pathname));
      expect(loginCallback(response), pathname).toBeNull();
    }
  });

  it("keeps app pages and protected APIs behind auth", async () => {
    const studio = await proxy(requestFor("/studio"));
    expect(studio.status).toBe(307);
    expect(loginCallback(studio)).toBe("/studio");

    const nestedCrawler = await proxy(requestFor("/robots.txt.bak"));
    expect(nestedCrawler.status).toBe(307);
    expect(loginCallback(nestedCrawler)).toBe("/robots.txt.bak");

    const generate = await proxy(requestFor("/api/generate"));
    expect(generate.status).toBe(401);
    expect(loginCallback(generate)).toBeNull();
  });

  it("does not send a custom-domain login redirect to the Vercel deployment host", async () => {
    const response = await proxy(new NextRequest("https://flashant.vercel.app/dashboard", {
      headers: {
        host: "flashant.cn",
        "x-forwarded-host": "flashant.cn",
        "x-forwarded-proto": "https",
      },
    }));
    expect(response.status).toBe(307);
    const location = response.headers.get("location") ?? "";
    expect(location.startsWith("https://flashant.cn/login")).toBe(true);
    expect(location).not.toContain("vercel.app");
    expect(new URL(location).searchParams.get("callbackUrl")).toBe("/dashboard");
  });

  it("sends pricing aliases to sign-up when logged out and to billing when logged in", async () => {
    const loggedOut = await proxy(requestFor("/pricing"));
    expect(loggedOut.status).toBe(308);
    expect(new URL(loggedOut.headers.get("location") ?? "", SITE_URL).pathname).toBe("/register");

    vi.mocked(auth).mockResolvedValueOnce({ user: { id: "user_1" } } as never);
    const loggedIn = await proxy(requestFor("/account"));
    expect(loggedIn.status).toBe(308);
    expect(new URL(loggedIn.headers.get("location") ?? "", SITE_URL).pathname).toBe("/settings/billing");
  });

  it("redirects the orphan project details page to the project", async () => {
    const response = await proxy(requestFor("/projects/proj_1/details"));
    expect(response.status).toBe(308);
    expect(new URL(response.headers.get("location") ?? "", SITE_URL).pathname).toBe("/projects/proj_1");
  });

  it("allows the public pages in robots.txt and does not disallow them", () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    const allowed = rules.flatMap((rule) => [rule.allow ?? []].flat());
    const disallowed = rules.flatMap((rule) => [rule.disallow ?? []].flat());

    expect(result.host).toBe("https://flashant.cn");
    expect(result.sitemap).toBe("https://flashant.cn/sitemap.xml");
    for (const pathname of PUBLIC_INDEXABLE_PATHS) {
      expect(allowed, pathname).toContain(pathname);
      expect(disallowed, pathname).not.toContain(pathname);
    }
  });

  it("lists the same public URLs in the sitemap", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://flashant.cn/",
      "https://flashant.cn/privacy",
      "https://flashant.cn/terms",
      "https://flashant.cn/acceptable-use",
      "https://flashant.cn/contact",
    ]);
  });
});
