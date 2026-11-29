import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import zh from "../../messages/zh.json";
import en from "../../messages/en.json";
import { generationPlatformSpec, PLATFORM_SPECS } from "@/lib/platform-specs";
import { officialPricingHref } from "@/lib/site-paths";

const ROOT = path.resolve(__dirname, "../..");

function source(relativePath: string) {
  return readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("site cleanup locks", () => {
  it("does not append retired platform spec suffixes during generation", () => {
    expect(generationPlatformSpec("SHOPIFY")?.promptSuffix).toBe(PLATFORM_SPECS.SHOPIFY.promptSuffix);
    expect(generationPlatformSpec("AMAZON")).toBeUndefined();
    expect(generationPlatformSpec("ETSY")).toBeUndefined();
    expect(generationPlatformSpec("TIKTOK_SHOP")).toBeUndefined();
    expect(generationPlatformSpec("")).toBeUndefined();
    expect(generationPlatformSpec(null)).toBeUndefined();
    expect(PLATFORM_SPECS.AMAZON.promptSuffix.length).toBeGreaterThan(0);
  });

  it("does not create an empty project when the studio page opens", () => {
    const studio = source("src/app/(dashboard)/studio/page.tsx");
    const boot = studio.slice(studio.indexOf("refreshQuota();"), studio.indexOf("Cleanup polling"));
    expect(boot).not.toContain("POST");
    expect(boot).not.toContain("ensureProject");
    expect(boot).not.toContain("JSON.stringify({})");
    expect(studio).toContain("resolveProjectId={ensureProject}");
  });

  it("removes the project-list regenerate action that does not generate", () => {
    const list = source("src/app/(dashboard)/projects/page.tsx");
    const batch = source("src/app/api/products/batch/route.ts");
    expect(list).not.toContain("handleRegenerate");
    expect(list).not.toContain("regenerate");
    expect(list).not.toContain("Regenerate");
    expect(batch).not.toContain("regenerate");
  });

  it("keeps the unused product control panel from offering retired platforms", () => {
    const panel = source("src/components/product/control-panel.tsx");
    expect(panel).toContain('value="SHOPIFY"');
    expect(panel).not.toContain("AMAZON");
    expect(panel).not.toContain("ETSY");
    expect(panel).not.toContain("TIKTOK_SHOP");
    expect(source("src/app/(dashboard)/studio/page.tsx")).not.toContain("product/control-panel");
  });

  it("does not leave an upscale button that reports success without saving", () => {
    const canvas = source("src/components/studio/preview-canvas/index.tsx");
    expect(canvas).not.toContain("/api/upscale");
    expect(canvas).not.toContain("upscaleButton");
    expect(canvas).not.toContain("upscaleSuccess");
  });

  it("gives the asset center an entry to generation and matching studio wording", () => {
    const assets = source("src/app/(dashboard)/assets/page.tsx");
    expect(assets).toContain('href="/studio"');
    expect(assets).toContain('data-testid="assets-go-generate"');
    expect(assets).toContain('t("sidebar.studio")');
    expect(zh.assets.emptyDesc).toContain("工作室");
    expect(zh.assets.emptyDesc).not.toContain("智能车间");
    expect(en.assets.emptyDesc).toContain("Studio");
  });

  it("points pricing buttons at sign-up or billing", () => {
    expect(officialPricingHref(false)).toBe("/register");
    expect(officialPricingHref(true)).toBe("/settings/billing");
    expect(source("src/components/landing/pricing-cards.tsx")).toContain("officialPricingHref");
    expect(source("src/components/landing/pricing-cards.tsx")).toContain("goToWorkspaceLabel");
    expect(zh.landing.pricing.goToWorkspace).toBe("管理套餐");
    expect(en.landing.pricing.goToWorkspace).toBe("Manage plan");
    expect(source("src/app/page.tsx")).not.toContain("plans.business.feature6");
    expect(source("src/components/legal/site-footer.tsx")).toContain('key: "landing.footer.privacy"');
    expect(source("src/components/legal/site-footer.tsx")).toContain("t(link.key)");
    expect(source("src/components/legal/site-footer.tsx")).not.toContain('label: "Privacy"');
    expect(source("src/components/ui/breadcrumb.tsx")).toContain('t("sidebar.dashboard")');
    expect(source("src/components/ui/breadcrumb.tsx")).not.toContain(">Home<");
    expect(source("src/components/theme-toggle.tsx")).toContain('t("common.switchToDark")');
    expect(source("src/components/theme-toggle.tsx")).not.toContain('"Switch to dark mode"');
    expect(source("src/components/settings/profile-edit-card.tsx")).not.toContain("Click to upload");
    expect(source("src/app/(dashboard)/dashboard/page.tsx")).not.toContain("No template");
    expect(source("src/app/(dashboard)/dashboard/page.tsx")).not.toContain("imgs");
    expect(source("src/app/(dashboard)/projects/page.tsx")).not.toContain('title="Delete"');
    expect(source("src/app/(dashboard)/projects/page.tsx")).not.toContain('title="Publish"');
    expect(source("src/app/(dashboard)/projects/page.tsx")).not.toContain("regenerate");
  });

  it("drops retired platforms and the 14-platform claim from homepage and onboarding copy", () => {
    const homepage = `${zh.landing.trustCloud.subtitle} ${zh.landing.workflow.step2.desc} ${zh.onboarding.step2Tip} ${zh.onboarding.step3Tip}`;
    const english = `${en.landing.trustCloud.subtitle} ${en.onboarding.step2Tip} ${en.onboarding.step3Tip}`;
    for (const copy of [homepage, english]) {
      expect(copy).not.toMatch(/Amazon|Etsy|TikTok|14/);
    }
    expect(zh.onboarding.step2Tip).toContain("Shopify");
    expect(source("src/components/landing/trust-cloud.tsx")).not.toContain("Amazon");
    expect(source("src/components/landing/trust-cloud.tsx")).toContain("Shopify");
  });

  it("keeps logged-in mobile navigation as real links", () => {
    const navbar = source("src/components/landing/navbar.tsx");
    const sidebar = source("src/app/(dashboard)/Sidebar.tsx");
    for (const href of ["/studio", "/projects", "/settings", "/dashboard", "/assets"]) {
      expect(navbar).toContain(`href="${href}"`);
      expect(sidebar).toContain(`href: "${href}"`);
    }
    expect(sidebar).toContain('data-testid="mobile-app-nav"');
  });
});
