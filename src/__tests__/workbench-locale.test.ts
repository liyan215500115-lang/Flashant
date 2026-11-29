import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import zh from "../../messages/zh.json";
import { translate } from "@/lib/translate";

const ROOT = path.resolve(__dirname, "../..");

const WORKBENCH_COPY: Array<[string, string, string]> = [
  ["sidebar.dashboard", "Dashboard", "工作台"],
  ["sidebar.studio", "Studio", "工作室"],
  ["sidebar.products", "My Projects", "我的项目"],
  ["sidebar.integrations", "Integrations", "平台链接"],
  ["sidebar.assetsCenter", "Asset Center", "素材中心"],
  ["sidebar.settings", "Settings", "系统设置"],
  ["products.title", "My Projects", "我的项目"],
  ["products.newProject", "New", "新建"],
  ["products.searchPlaceholder", "Search projects...", "搜索项目..."],
  ["products.allStatus", "All statuses", "全部状态"],
  ["products.sortNewest", "Newest first", "最近更新"],
  ["products.sortOldest", "Oldest first", "最早更新"],
  ["products.total", "{count} projects", "共 {count} 个项目"],
  ["status.DRAFT", "Draft", "草稿"],
  ["status.GENERATING", "Generating", "生成中"],
  ["status.GENERATED", "Generated", "已生成"],
  ["status.REVIEW", "Pending review", "待审核"],
  ["status.PUBLISHED", "Published", "已发布"],
  ["status.FAILED", "Failed", "失败"],
  ["studio.title", "New project", "新建项目"],
  ["studio.editingTitle", "Edit project", "编辑项目"],
  ["studio.viewProject", "View project", "查看项目"],
  ["studio.desc", "Upload a product image, pick a style, and generate product photos in one click.", "上传产品图，选风格，一键生成商品图"],
  ["detail.delete", "Delete", "删除"],
  ["detail.allDone", "All generations complete", "全部生成完成"],
  ["detail.imagesReady", "product images ready", "张商品图已就绪"],
  ["detail.imagesUnavailable", "Generation finished, but {count} image files are no longer available", "生成已完成，但 {count} 张图片文件已失效，无法显示"],
  ["detail.download", "Download", "下载"],
  ["detail.publishShopify", "Publish to Shopify", "发布到 Shopify"],
  ["detail.aiEdit", "Continue editing", "继续编辑"],
  ["detail.backToStudio", "Back to studio", "返回工作室"],
  ["detail.notGenerated", "Not generated", "未生成"],
  ["detail.noShotsTitle", "No shots yet", "还没有成片"],
  ["detail.continueInStudio", "Continue in studio", "在工作室继续生成"],
  ["detail.selectImages", "Select images", "选择图片"],
  ["detail.quotaRemaining", "Remaining this month", "本月剩余"],
  ["detail.quotaRetry", "Reload", "重新读取"],
  ["detail.imageUnavailable", "Unavailable", "图片已失效"],
  ["assets.emptyDesc", "Go to Studio to generate your first product image", "前往工作室生成第一张商品图"],
];

describe("workbench locale strings", () => {
  it.each(WORKBENCH_COPY)("%s is translated in English and Chinese", (key, english, chinese) => {
    expect(translate(en, key)).toBe(english);
    expect(translate(zh, key)).toBe(chinese);
    expect(translate(en, key)).not.toBe(translate(zh, key));
  });

  it("keeps the empty-state title free of the scene word that belongs in the sentence", () => {
    expect(translate(zh, "detail.noShotsTitle")).toBe("还没有成片");
    expect(translate(zh, "detail.noShotsTitle")).not.toContain("场景");
    expect(translate(zh, "detail.noShotsSource")).toContain("场景");
    expect(translate(zh, "detail.noShotsEmpty")).toContain("场景");
  });

  it("keeps the project page and sidebar on the message catalogs", () => {
    const page = readFileSync(path.join(ROOT, "src/app/(dashboard)/projects/[id]/page.tsx"), "utf8");
    const view = readFileSync(path.join(ROOT, "src/components/project/project-detail-view.tsx"), "utf8");
    const publish = readFileSync(path.join(ROOT, "src/app/(dashboard)/projects/[id]/publish/page.tsx"), "utf8");
    const surface = `${page}\n${view}`;
    const sidebar = readFileSync(path.join(ROOT, "src/app/(dashboard)/Sidebar.tsx"), "utf8");
    expect(surface).toContain('t("sidebar.products")');
    expect(surface).toContain('t("detail.delete")');
    expect(surface).toContain('t("detail.download")');
    expect(surface).toContain('t("detail.publishShopify")');
    expect(surface).toContain('t("detail.aiEdit")');
    expect(surface).toContain('t("detail.selectImages")');
    expect(surface).toContain('t("detail.quotaRemaining")');
    expect(surface).toContain('t("detail.quotaRetry")');
    expect(surface).not.toContain('t("detail.quotaUnavailable")');
    expect(surface).not.toContain("Couldn't load remaining quota");
    expect(surface).not.toContain("剩余额度加载失败");
    expect(view).toContain("<AiEditLink");
    expect(surface).not.toContain('<Link href={`/studio?projectId=${project.id}`}>');
    expect(view).toContain("href={`/projects/${projectId}/publish`}");
    expect(surface).not.toMatch(/<Link[^>]*>\s*<Button/);
    expect(publish).not.toMatch(/<Link[^>]*>\s*<Button/);
    expect(publish).toContain('href="/integrations"');
    expect(page).toContain("generationStatusText");
    expect(page).not.toContain("All generations complete");
    expect(surface).not.toContain(">我的项目<");
    expect(surface).not.toContain("发布到 Shopify");
    expect(surface).not.toContain("选择图片");
    expect(sidebar).toContain('t("sidebar.dashboard")');
    expect(sidebar).toContain('t("sidebar.studio")');
    expect(sidebar).toContain('t("sidebar.products")');
    expect(sidebar).toContain('t("sidebar.assetsCenter")');
    expect(sidebar).toContain('t("sidebar.settings")');
    expect(sidebar).not.toContain("editingTitle");
    expect(sidebar).not.toContain("editingProject");
    expect(sidebar).not.toContain(">Dashboard<");
    expect(sidebar).not.toContain(">New Project<");
    expect(sidebar).not.toContain(">编辑项目<");
    expect(sidebar).not.toContain(">新建项目<");
    expect(sidebar).not.toContain(">Asset Center<");
    const studioPage = readFileSync(path.join(ROOT, "src/app/(dashboard)/studio/page.tsx"), "utf8");
    const studioHeader = readFileSync(path.join(ROOT, "src/components/studio/studio-page-header.tsx"), "utf8");
    expect(studioPage).toContain("<StudioPageHeader");
    expect(studioPage).not.toContain("View project");
    expect(studioHeader).toContain('t("studio.viewProject")');
    expect(studioHeader).toContain('t("sidebar.studio")');
    expect(studioHeader).not.toContain("editingTitle");
    expect(studioHeader).not.toContain('t("studio.title")');
    expect(studioHeader).toContain('href={`/projects/${projectId}`}');
    expect(studioHeader).not.toContain("next/link");
    expect(studioHeader).not.toContain("View project");
    expect(`${studioPage}\n${studioHeader}`).not.toContain("→");
    const list = readFileSync(path.join(ROOT, "src/app/(dashboard)/projects/page.tsx"), "utf8");
    expect(list).toContain("<FilterCombo");
    expect(list).not.toContain("<select");
    expect(list).toContain('href="/studio"');
    const settings = readFileSync(path.join(ROOT, "src/app/(dashboard)/settings/page.tsx"), "utf8");
    expect(settings).toContain('href="/integrations"');
    expect(translate(zh, "integrations.title")).toBe("平台链接");
  });

  it("has the redesigned detail strings in every catalog", () => {
    const keys = ["aiEdit", "notGenerated", "shots", "shotCount", "noShotsTitle", "noShotsSource", "noShotsEmpty", "continueInStudio", "originalBadge", "editLocalHint"];
    const files = readdirSync(path.join(ROOT, "messages")).filter((name) => name.endsWith(".json"));
    expect(files.length).toBeGreaterThanOrEqual(10);
    for (const name of files) {
      const detail = JSON.parse(readFileSync(path.join(ROOT, "messages", name), "utf8")).detail;
      for (const key of keys) expect(detail[key], `${name} ${key}`).toBeTruthy();
    }
  });

  it("localizes the reviewed chrome strings in every catalog", () => {
    const keys = [
      "common.switchToDark",
      "common.switchToLight",
      "batch.publishSingle",
      "batch.deleteSingle",
      "batch.noTemplate",
      "products.imagesCount",
      "products.resultsCount",
      "settings.avatarHint",
      "landing.footer.privacy",
      "landing.footer.terms",
      "landing.footer.acceptableUse",
      "landing.footer.contact",
      "landing.pricing.goToWorkspace",
      "sidebar.dashboard",
      "sidebar.studio",
    ];
    const files = readdirSync(path.join(ROOT, "messages")).filter((name) => name.endsWith(".json"));
    expect(files).toHaveLength(10);
    for (const name of files) {
      const messages = JSON.parse(readFileSync(path.join(ROOT, "messages", name), "utf8"));
      for (const key of keys) {
        const value = translate(messages, key);
        expect(value, `${name} ${key}`).not.toBe(key);
        expect(value.trim(), `${name} ${key}`).not.toBe("");
      }
    }
    expect(translate(zh, "batch.deleteSingle")).toBe("删除");
    expect(translate(zh, "batch.publishSingle")).toBe("发布");
    expect(translate(zh, "batch.noTemplate")).toBe("未选择模板");
    expect(translate(zh, "landing.pricing.goToWorkspace")).toBe("管理套餐");
    expect(translate(zh, "landing.footer.privacy")).toBe("隐私政策");
    expect(translate(zh, "settings.avatarHint")).toContain("点击上传");
    expect(translate(zh, "common.switchToDark")).toBe("切换到深色模式");
    expect(translate(zh, "sidebar.dashboard")).toBe("工作台");
    expect(translate(zh, "sidebar.studio")).toBe("工作室");
    expect(translate(en, "landing.pricing.goToWorkspace")).toBe("Manage plan");
    expect(translate(en, "common.switchToDark")).toBe("Switch to dark mode");
    expect(translate(zh, "products.imagesCount")).toContain("张");
    expect(translate(zh, "products.resultsCount")).toContain("个");
  });
});
