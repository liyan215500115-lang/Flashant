import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import zh from "../../messages/zh.json";
import en from "../../messages/en.json";
import { generationPlatformSpec, PLATFORM_SPECS } from "@/lib/platform-specs";
import { officialPricingHref } from "@/lib/site-paths";
import { translate, type JsonMessage } from "@/lib/translate";

const ROOT = path.resolve(__dirname, "../..");

function source(relativePath: string) {
  return readFileSync(path.join(ROOT, relativePath), "utf8");
}

const LOCALE_COPY: Record<string, Record<string, string>> = {
  zh: {
    "integrations.desc": "连接 Shopify 店铺。这是目前唯一的一键发布渠道。",
    "integrations.shopifyOnly": "可一键发布。其他平台请下载后自行上传。",
    "integrations.connectedSuccess": "Shopify 已连接。你可以在项目里发布图片。",
    "integrations.connectError": "Shopify 连接失败。请检查店铺域名后重试。",
    "settings.platformDesc": "连接 Shopify 店铺后，可以把图片发布到店铺。",
    "onboarding.step3Title": "先下载",
    "workspace.emptyDesc": "上传产品图，生成场景图后先下载。发布到 Shopify 为可选项。",
  },
  en: {
    "integrations.desc": "Connect your Shopify store. This is the only one-click publish path.",
    "integrations.shopifyOnly": "One-click publish. Other platforms are download-only.",
    "integrations.connectedSuccess": "Shopify is connected. You can publish from a project.",
    "integrations.connectError": "Shopify connection failed. Check the store domain and try again.",
    "settings.platformDesc": "Connect your Shopify store to publish images there.",
    "onboarding.step3Title": "Download first",
    "workspace.emptyDesc": "Upload a product image, generate scenes, then download. Publishing to Shopify is optional.",
  },
  ja: {
    "integrations.desc": "Shopify ストアを接続します。これが唯一のワンクリック公開経路です。",
    "integrations.shopifyOnly": "ワンクリックで公開できます。その他のプラットフォームはダウンロードして自分でアップロードしてください。",
    "integrations.connectedSuccess": "Shopify を接続しました。プロジェクトから画像を公開できます。",
    "integrations.connectError": "Shopify の接続に失敗しました。ストアのドメインを確認して、もう一度お試しください。",
    "settings.platformDesc": "Shopify ストアを接続すると、画像をそのストアに公開できます。",
    "onboarding.step3Title": "まずダウンロード",
    "workspace.emptyDesc": "商品画像をアップロードし、シーン画像を生成してからダウンロードしてください。Shopify への公開は任意です。",
  },
  ko: {
    "integrations.desc": "Shopify 스토어를 연결하세요. 이 경로만 원클릭 게시를 지원합니다.",
    "integrations.shopifyOnly": "원클릭으로 게시할 수 있습니다. 다른 플랫폼은 다운로드한 뒤 직접 업로드하세요.",
    "integrations.connectedSuccess": "Shopify가 연결되었습니다. 프로젝트에서 이미지를 게시할 수 있습니다.",
    "integrations.connectError": "Shopify 연결에 실패했습니다. 스토어 도메인을 확인한 뒤 다시 시도하세요.",
    "settings.platformDesc": "Shopify 스토어를 연결하면 이미지를 스토어에 게시할 수 있습니다.",
    "onboarding.step3Title": "먼저 다운로드",
    "workspace.emptyDesc": "제품 이미지를 업로드하고, 장면 이미지를 생성한 뒤 먼저 다운로드하세요. Shopify 발행은 선택 사항입니다.",
  },
  de: {
    "integrations.desc": "Verbinden Sie Ihren Shopify-Shop. Das ist der einzige Weg zur Veröffentlichung mit einem Klick.",
    "integrations.shopifyOnly": "Veröffentlichung mit einem Klick. Andere Plattformen bitte herunterladen und selbst hochladen.",
    "integrations.connectedSuccess": "Shopify ist verbunden. Sie können in einem Projekt Bilder veröffentlichen.",
    "integrations.connectError": "Shopify-Verbindung fehlgeschlagen. Prüfen Sie die Shop-Domain und versuchen Sie es erneut.",
    "settings.platformDesc": "Verbinden Sie Ihren Shopify-Shop, um dort Bilder zu veröffentlichen.",
    "onboarding.step3Title": "Zuerst herunterladen",
    "workspace.emptyDesc": "Lade ein Produktbild hoch, generiere Szenenbilder und lade sie herunter. Veröffentlichen zu Shopify ist optional.",
  },
  fr: {
    "integrations.desc": "Connectez votre boutique Shopify. C'est le seul moyen de publier en un clic.",
    "integrations.shopifyOnly": "Publication en un clic. Pour les autres plateformes, téléchargez puis importez vous-même.",
    "integrations.connectedSuccess": "Shopify est connecté. Vous pouvez publier des images depuis un projet.",
    "integrations.connectError": "La connexion à Shopify a échoué. Vérifiez le domaine de la boutique, puis réessayez.",
    "settings.platformDesc": "Connectez votre boutique Shopify pour y publier des images.",
    "onboarding.step3Title": "Téléchargement d'abord",
    "workspace.emptyDesc": "Téléversez une image produit, générez des scènes, puis téléchargez-les. Publier sur Shopify est facultatif.",
  },
  es: {
    "integrations.desc": "Conecta tu tienda de Shopify. Es la única vía de publicación con un clic.",
    "integrations.shopifyOnly": "Publicación con un clic. En las demás plataformas, descarga y súbelas tú.",
    "integrations.connectedSuccess": "Shopify está conectado. Puedes publicar imágenes desde un proyecto.",
    "integrations.connectError": "No se pudo conectar con Shopify. Revisa el dominio de la tienda e inténtalo de nuevo.",
    "settings.platformDesc": "Conecta tu tienda de Shopify para publicar las imágenes allí.",
    "onboarding.step3Title": "Primero descarga",
    "workspace.emptyDesc": "Sube una imagen de producto, genera escenas y luego descárgalas. Publicar en Shopify es opcional.",
  },
  it: {
    "integrations.desc": "Collega il tuo negozio Shopify. È l'unico percorso di pubblicazione con un clic.",
    "integrations.shopifyOnly": "Pubblicazione con un clic. Per le altre piattaforme, scarica e carica tu i file.",
    "integrations.connectedSuccess": "Shopify è collegato. Puoi pubblicare immagini da un progetto.",
    "integrations.connectError": "Connessione a Shopify non riuscita. Controlla il dominio del negozio e riprova.",
    "settings.platformDesc": "Collega il tuo negozio Shopify per pubblicare lì le immagini.",
    "onboarding.step3Title": "Prima il download",
    "workspace.emptyDesc": "Carica un'immagine del prodotto, genera le scene e poi scaricale. Pubblicare su Shopify è facoltativo.",
  },
  "pt-BR": {
    "integrations.desc": "Conecte sua loja Shopify. Este é o único caminho de publicação com um clique.",
    "integrations.shopifyOnly": "Publicação com um clique. Nas outras plataformas, baixe e envie você mesmo.",
    "integrations.connectedSuccess": "O Shopify está conectado. Você pode publicar imagens a partir de um projeto.",
    "integrations.connectError": "Falha ao conectar o Shopify. Verifique o domínio da loja e tente novamente.",
    "settings.platformDesc": "Conecte sua loja Shopify para publicar as imagens nela.",
    "onboarding.step3Title": "Baixe primeiro",
    "workspace.emptyDesc": "Envie uma imagem do produto, gere as cenas e baixe as imagens. Publicar no Shopify é opcional.",
  },
  ar: {
    "integrations.desc": "اربط متجر Shopify. هذا هو مسار النشر بنقرة واحدة الوحيد.",
    "integrations.shopifyOnly": "يمكن النشر بنقرة واحدة. للمنصات الأخرى، نزّل الملفات ثم ارفعها بنفسك.",
    "integrations.connectedSuccess": "تم ربط Shopify. يمكنك نشر الصور من المشروع.",
    "integrations.connectError": "فشل ربط Shopify. تحقق من نطاق المتجر ثم أعد المحاولة.",
    "settings.platformDesc": "اربط متجر Shopify لنشر الصور فيه.",
    "onboarding.step3Title": "التنزيل أولًا",
    "workspace.emptyDesc": "ارفع صورة المنتج، وأنشئ صور المشاهد، ثم نزّلها. النشر إلى Shopify اختياري.",
  },
};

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

  it("removes retired publish claims from every locale catalog", () => {
    const files = readdirSync(path.join(ROOT, "messages")).filter((name) => name.endsWith(".json")).sort();
    expect(files).toEqual([
      "ar.json",
      "de.json",
      "en.json",
      "es.json",
      "fr.json",
      "it.json",
      "ja.json",
      "ko.json",
      "pt-BR.json",
      "zh.json",
    ]);

    const deadKeys = [
      "integrations.helpNoTiktok",
      "integrations.helpNoTiktokDesc",
      "integrations.helpTiktokGuide",
      "integrations.helpTiktokGuideDesc",
      "landing.trustCloud.more",
      "landing.trustCloud.modalTitle",
      "products.createPrompt",
    ];
    const retiredPhrases = [
      "helpNoTiktok",
      "helpTiktokGuide",
      "+10",
      "ほか10",
      "One-Click Publish or Download",
      "Connect e-commerce platforms for one-click publishing",
      "Connect e-commerce platforms for publishing",
      "one-click publish to Shopify",
      "publish to e-commerce",
      "发布到电商平台",
      "绑定电商平台以发布商品图",
    ];

    for (const name of files) {
      const raw = source(`messages/${name}`);
      const messages = JSON.parse(raw) as JsonMessage;
      const locale = name.replace(/\.json$/, "");
      for (const key of deadKeys) {
        expect(translate(messages, key), `${name} ${key}`).toBe(key);
      }
      for (const phrase of retiredPhrases) {
        expect(raw, `${name} still contains ${phrase}`).not.toContain(phrase);
      }
      expect(raw, name).not.toMatch(/"more"\s*:/);
      expect(raw, name).not.toMatch(/"modalTitle"\s*:/);
      const expected = LOCALE_COPY[locale];
      expect(expected, locale).toBeTruthy();
      for (const [key, value] of Object.entries(expected)) {
        expect(translate(messages, key), `${name} ${key}`).toBe(value);
      }
      expect(translate(messages, "studio.detailImagesDesc"), name).toMatch(/14/);
      expect(translate(messages, "landing.pricing.plans.pro.feature3"), name).toMatch(/Shopify/);
    }

    const page = source("src/app/page.tsx");
    const cloud = source("src/components/landing/trust-cloud.tsx");
    const help = source("src/components/integrations/help-section.tsx");
    expect(page).not.toContain("moreLabel");
    expect(page).not.toContain("modalTitle");
    expect(page).not.toContain("landing.trustCloud.more");
    expect(cloud).not.toContain("moreLabel");
    expect(cloud).not.toContain("modalTitle");
    expect(cloud).toContain("Shopify");
    expect(help).toContain("helpNoShopify");
    expect(help).not.toContain("helpNoTiktok");
    expect(help).not.toContain("TikTok");
    expect(zh.landing.hero.headlineHighlight).toBe("拍完就用。");
    expect(zh.landing.trustCloud.title).toBe("先下载。连上 Shopify 后再发布。");
    expect(en.landing.trustCloud.subtitle).toContain("Shopify is the only store");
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
