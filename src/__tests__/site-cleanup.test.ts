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
    "integrations.desc": "成片可下载后用于任意平台。连接 Shopify，即可一键发布到店铺。",
    "integrations.shopifyOnly": "可一键发布到店铺。其他平台请下载后自行上传。",
    "integrations.connectedSuccess": "Shopify 已连接。你可以在项目里发布图片。",
    "integrations.connectError": "Shopify 连接失败。请检查店铺域名后重试。",
    "settings.platformDesc": "成片可下载，发布到任意平台；连上 Shopify，即可一键发到店铺。",
    "onboarding.step2Desc": "选择场景风格。成片下载后可用于任意平台，连上 Shopify 即可一键发布。也可以不指定规格，直接生成。",
    "onboarding.step2Tip": "连上 Shopify 即可一键发布。不指定规格也可以直接生成。",
    "onboarding.step3Title": "下载成片，用于任意平台",
    "onboarding.step3Desc": "下载生成的图片，用于任意销售平台。连接 Shopify 后，也可以一键发布到店铺。",
    "onboarding.step3Tip": "下载后可用于任意平台；连接 Shopify 即可一键发布。",
    "workspace.emptyDesc": "上传产品图，生成场景图。下载后可用于任意平台，也可一键发到 Shopify。",
    "publish.desc": "成片可下载后用于任意平台。连接 Shopify，即可一键发布到店铺。下载保存原始文件，不会按平台尺寸重新导出。",
    "publish.publishableHint": "一键发布会把选中的图片发到 Shopify 店铺。其他平台请下载后自行上传。",
  },
  en: {
    "integrations.desc": "Download your images for any platform. Connect Shopify to publish to your store in one click.",
    "integrations.shopifyOnly": "One-click publish to Shopify. For any other platform, download and upload it yourself.",
    "integrations.connectedSuccess": "Shopify is connected. You can publish from a project.",
    "integrations.connectError": "Shopify connection failed. Check the store domain and try again.",
    "settings.platformDesc": "Download your images and publish them on any platform. Connect Shopify to publish to your store in one click.",
    "onboarding.step2Desc": "Pick a style. Download the images for any platform, or connect Shopify to publish in one click. You can also generate without a platform spec.",
    "onboarding.step2Tip": "Connect Shopify to publish in one click. Generating without a spec is fine.",
    "onboarding.step3Title": "Download and use on any platform",
    "onboarding.step3Desc": "Download your images and use them on any sales platform. Once Shopify is connected, you can also publish to your store in one click.",
    "onboarding.step3Tip": "Download for any platform, or publish to Shopify in one click.",
    "workspace.emptyDesc": "Upload a product photo, generate scene images, then download them for any platform — or publish to Shopify in one click.",
    "publish.desc": "Download your images for any platform. Connect Shopify to publish to your store in one click. Download saves the original file and does not resize or convert it.",
    "publish.publishableHint": "One-click publish sends the selected images to your Shopify store. For any other platform, download and upload it yourself.",
  },
  ja: {
    "integrations.desc": "完成画像はダウンロードして、どのプラットフォームでも使えます。Shopify を接続すれば、ストアへワンクリックで公開できます。",
    "integrations.shopifyOnly": "Shopify へワンクリックで公開できます。その他のプラットフォームは、ダウンロードして自分でアップロードしてください。",
    "integrations.connectedSuccess": "Shopify を接続しました。プロジェクトから画像を公開できます。",
    "integrations.connectError": "Shopify の接続に失敗しました。ストアのドメインを確認して、もう一度お試しください。",
    "settings.platformDesc": "完成画像はダウンロードして、どのプラットフォームにも公開できます。Shopify を接続すれば、ストアへワンクリックで公開できます。",
    "onboarding.step2Desc": "スタイルを選びます。完成画像はダウンロードしてどのプラットフォームでも使え、Shopify を接続すればワンクリックで公開できます。仕様を指定せずに生成することもできます。",
    "onboarding.step2Tip": "Shopify を接続すればワンクリックで公開できます。仕様なしでも生成できます。",
    "onboarding.step3Title": "ダウンロードして、どのプラットフォームでも使う",
    "onboarding.step3Desc": "生成した画像をダウンロードし、どの販売プラットフォームでも使えます。Shopify を接続すれば、ストアへワンクリックで公開することもできます。",
    "onboarding.step3Tip": "ダウンロードすればどのプラットフォームでも使えます。Shopify へはワンクリックで公開できます。",
    "workspace.emptyDesc": "商品写真をアップロードし、シーン画像を生成してから、どのプラットフォーム用にもダウンロードできます。Shopify へはワンクリックで公開することもできます。",
    "publish.desc": "完成画像はダウンロードして、どのプラットフォームでも使えます。Shopify を接続すれば、ストアへワンクリックで公開できます。ダウンロードは元のファイルのまま保存され、サイズや形式は変わりません。",
    "publish.publishableHint": "ワンクリック公開は、選んだ画像を Shopify ストアへ送ります。その他のプラットフォームは、ダウンロードして自分でアップロードしてください。",
  },
  ko: {
    "integrations.desc": "완성 이미지는 다운로드해 어떤 플랫폼에서든 사용할 수 있습니다. Shopify를 연결하면 스토어에 원클릭으로 게시할 수 있습니다.",
    "integrations.shopifyOnly": "Shopify에 원클릭으로 게시합니다. 다른 플랫폼은 다운로드한 뒤 직접 업로드하세요.",
    "integrations.connectedSuccess": "Shopify가 연결되었습니다. 프로젝트에서 이미지를 게시할 수 있습니다.",
    "integrations.connectError": "Shopify 연결에 실패했습니다. 스토어 도메인을 확인한 뒤 다시 시도하세요.",
    "settings.platformDesc": "완성 이미지는 다운로드해 어떤 플랫폼에도 게시할 수 있습니다. Shopify를 연결하면 스토어에 원클릭으로 게시할 수 있습니다.",
    "onboarding.step2Desc": "스타일을 고르세요. 완성 이미지는 다운로드해 어떤 플랫폼에서든 쓸 수 있고, Shopify를 연결하면 원클릭으로 게시할 수 있습니다. 규격 없이 생성할 수도 있습니다.",
    "onboarding.step2Tip": "Shopify를 연결하면 원클릭으로 게시할 수 있습니다. 규격 없이도 생성할 수 있습니다.",
    "onboarding.step3Title": "다운로드해 어떤 플랫폼에서든 사용",
    "onboarding.step3Desc": "생성된 이미지를 다운로드해 어떤 판매 플랫폼에서든 사용하세요. Shopify를 연결하면 스토어에 원클릭으로 게시할 수도 있습니다.",
    "onboarding.step3Tip": "다운로드하면 어떤 플랫폼에서든 사용할 수 있고, Shopify에는 원클릭으로 게시할 수 있습니다.",
    "workspace.emptyDesc": "제품 사진을 업로드하고 장면 이미지를 만든 뒤, 어떤 플랫폼에서든 쓰도록 다운로드하세요. Shopify에는 원클릭으로 게시할 수도 있습니다.",
    "publish.desc": "완성 이미지는 다운로드해 어떤 플랫폼에서든 사용할 수 있습니다. Shopify를 연결하면 스토어에 원클릭으로 게시할 수 있습니다. 다운로드는 원본 파일을 저장하며, 크기나 형식을 바꾸지 않습니다.",
    "publish.publishableHint": "원클릭 게시는 선택한 이미지를 Shopify 스토어로 보냅니다. 다른 플랫폼은 다운로드한 뒤 직접 업로드하세요.",
  },
  de: {
    "integrations.desc": "Lade deine Bilder für jede Plattform herunter. Verbinde Shopify, um sie mit einem Klick in deinen Shop zu stellen.",
    "integrations.shopifyOnly": "Mit einem Klick in deinen Shopify-Shop stellen. Für jede andere Plattform die Datei herunterladen und selbst hochladen.",
    "integrations.connectedSuccess": "Shopify ist verbunden. Sie können in einem Projekt Bilder veröffentlichen.",
    "integrations.connectError": "Shopify-Verbindung fehlgeschlagen. Prüfen Sie die Shop-Domain und versuchen Sie es erneut.",
    "settings.platformDesc": "Lade deine Bilder herunter und veröffentliche sie auf jeder Plattform. Verbinde Shopify, um sie mit einem Klick in deinen Shop zu stellen.",
    "onboarding.step2Desc": "Wähle einen Stil. Lade die Bilder für jede Plattform herunter oder verbinde Shopify, um mit einem Klick zu veröffentlichen. Du kannst auch ohne Spezifikation erzeugen.",
    "onboarding.step2Tip": "Verbinde Shopify, um mit einem Klick zu veröffentlichen. Erzeugen ohne Spezifikation ist möglich.",
    "onboarding.step3Title": "Herunterladen und auf jeder Plattform nutzen",
    "onboarding.step3Desc": "Lade deine Bilder herunter und nutze sie auf jeder Verkaufsplattform. Sobald Shopify verbunden ist, kannst du sie auch mit einem Klick in deinen Shop stellen.",
    "onboarding.step3Tip": "Für jede Plattform herunterladen oder mit einem Klick auf Shopify veröffentlichen.",
    "workspace.emptyDesc": "Lade ein Produktfoto hoch, generiere Szenenbilder und lade sie für jede Plattform herunter — oder veröffentliche sie mit einem Klick auf Shopify.",
    "publish.desc": "Lade deine Bilder für jede Plattform herunter. Verbinde Shopify, um sie mit einem Klick in deinen Shop zu stellen. Der Download speichert die Originaldatei und ändert Größe oder Format nicht.",
    "publish.publishableHint": "Mit einem Klick gehen die ausgewählten Bilder in deinen Shopify-Shop. Für jede andere Plattform die Datei herunterladen und selbst hochladen.",
  },
  fr: {
    "integrations.desc": "Téléchargez vos images pour n'importe quelle plateforme. Connectez Shopify pour publier dans votre boutique en un clic.",
    "integrations.shopifyOnly": "Publication en un clic sur Shopify. Pour toute autre plateforme, téléchargez le fichier et importez-le vous-même.",
    "integrations.connectedSuccess": "Shopify est connecté. Vous pouvez publier des images depuis un projet.",
    "integrations.connectError": "La connexion à Shopify a échoué. Vérifiez le domaine de la boutique, puis réessayez.",
    "settings.platformDesc": "Téléchargez vos images et publiez-les sur n'importe quelle plateforme. Connectez Shopify pour publier dans votre boutique en un clic.",
    "onboarding.step2Desc": "Choisissez un style. Téléchargez les images pour n'importe quelle plateforme, ou connectez Shopify pour publier en un clic. Vous pouvez aussi générer sans spécification.",
    "onboarding.step2Tip": "Connectez Shopify pour publier en un clic. Générer sans spécification est possible.",
    "onboarding.step3Title": "Téléchargez et utilisez sur n'importe quelle plateforme",
    "onboarding.step3Desc": "Téléchargez vos images et utilisez-les sur n'importe quelle plateforme de vente. Une fois Shopify connecté, vous pouvez aussi publier dans votre boutique en un clic.",
    "onboarding.step3Tip": "Téléchargez pour n'importe quelle plateforme, ou publiez sur Shopify en un clic.",
    "workspace.emptyDesc": "Importez une photo produit, générez des images de scène, puis téléchargez-les pour n'importe quelle plateforme — ou publiez-les sur Shopify en un clic.",
    "publish.desc": "Téléchargez vos images pour n'importe quelle plateforme. Connectez Shopify pour publier dans votre boutique en un clic. Le téléchargement conserve le fichier d'origine, sans en changer la taille ni le format.",
    "publish.publishableHint": "La publication en un clic envoie les images sélectionnées dans votre boutique Shopify. Pour toute autre plateforme, téléchargez le fichier et importez-le vous-même.",
  },
  es: {
    "integrations.desc": "Descarga tus imágenes para cualquier plataforma. Conecta Shopify para publicarlas en tu tienda con un clic.",
    "integrations.shopifyOnly": "Publicación en Shopify con un clic. Para cualquier otra plataforma, descárgala y súbela tú.",
    "integrations.connectedSuccess": "Shopify está conectado. Puedes publicar imágenes desde un proyecto.",
    "integrations.connectError": "No se pudo conectar con Shopify. Revisa el dominio de la tienda e inténtalo de nuevo.",
    "settings.platformDesc": "Descarga tus imágenes y publícalas en cualquier plataforma. Conecta Shopify para publicarlas en tu tienda con un clic.",
    "onboarding.step2Desc": "Elige un estilo. Descarga las imágenes para cualquier plataforma, o conecta Shopify para publicar con un clic. También puedes generar sin una especificación.",
    "onboarding.step2Tip": "Conecta Shopify para publicar con un clic. Generar sin especificación está bien.",
    "onboarding.step3Title": "Descarga y úsalas en cualquier plataforma",
    "onboarding.step3Desc": "Descarga tus imágenes y úsalas en cualquier plataforma de venta. Cuando Shopify esté conectado, también puedes publicarlas en tu tienda con un clic.",
    "onboarding.step3Tip": "Descarga para cualquier plataforma, o publica en Shopify con un clic.",
    "workspace.emptyDesc": "Sube una foto de producto, genera imágenes de escena y descárgalas para cualquier plataforma, o publícalas en Shopify con un clic.",
    "publish.desc": "Descarga tus imágenes para cualquier plataforma. Conecta Shopify para publicarlas en tu tienda con un clic. La descarga guarda el archivo original y no cambia su tamaño ni su formato.",
    "publish.publishableHint": "La publicación con un clic envía las imágenes seleccionadas a tu tienda de Shopify. Para cualquier otra plataforma, descárgalas y súbelas tú.",
  },
  it: {
    "integrations.desc": "Scarica le immagini per qualsiasi piattaforma. Collega Shopify per pubblicarle nel tuo negozio con un clic.",
    "integrations.shopifyOnly": "Pubblicazione su Shopify con un clic. Per qualsiasi altra piattaforma, scarica il file e caricalo tu.",
    "integrations.connectedSuccess": "Shopify è collegato. Puoi pubblicare immagini da un progetto.",
    "integrations.connectError": "Connessione a Shopify non riuscita. Controlla il dominio del negozio e riprova.",
    "settings.platformDesc": "Scarica le immagini e pubblicale su qualsiasi piattaforma. Collega Shopify per pubblicarle nel tuo negozio con un clic.",
    "onboarding.step2Desc": "Scegli uno stile. Scarica le immagini per qualsiasi piattaforma, oppure collega Shopify per pubblicare con un clic. Puoi anche generare senza una specifica.",
    "onboarding.step2Tip": "Collega Shopify per pubblicare con un clic. Generare senza specifica va bene.",
    "onboarding.step3Title": "Scarica e usa su qualsiasi piattaforma",
    "onboarding.step3Desc": "Scarica le immagini e usale su qualsiasi piattaforma di vendita. Con Shopify collegato, puoi anche pubblicarle nel tuo negozio con un clic.",
    "onboarding.step3Tip": "Scarica per qualsiasi piattaforma, oppure pubblica su Shopify con un clic.",
    "workspace.emptyDesc": "Carica una foto del prodotto, genera immagini di scena e scaricale per qualsiasi piattaforma — oppure pubblicale su Shopify con un clic.",
    "publish.desc": "Scarica le immagini per qualsiasi piattaforma. Collega Shopify per pubblicarle nel tuo negozio con un clic. Il download conserva il file originale e non ne cambia dimensioni o formato.",
    "publish.publishableHint": "La pubblicazione con un clic invia le immagini selezionate al tuo negozio Shopify. Per qualsiasi altra piattaforma, scarica il file e caricalo tu.",
  },
  "pt-BR": {
    "integrations.desc": "Baixe suas imagens para qualquer plataforma. Conecte o Shopify para publicar na sua loja com um clique.",
    "integrations.shopifyOnly": "Publicação no Shopify com um clique. Em qualquer outra plataforma, baixe o arquivo e envie você mesmo.",
    "integrations.connectedSuccess": "O Shopify está conectado. Você pode publicar imagens a partir de um projeto.",
    "integrations.connectError": "Falha ao conectar o Shopify. Verifique o domínio da loja e tente novamente.",
    "settings.platformDesc": "Baixe suas imagens e publique-as em qualquer plataforma. Conecte o Shopify para publicar na sua loja com um clique.",
    "onboarding.step2Desc": "Escolha um estilo. Baixe as imagens para qualquer plataforma ou conecte o Shopify para publicar com um clique. Você também pode gerar sem uma especificação.",
    "onboarding.step2Tip": "Conecte o Shopify para publicar com um clique. Gerar sem especificação está certo.",
    "onboarding.step3Title": "Baixe e use em qualquer plataforma",
    "onboarding.step3Desc": "Baixe suas imagens e use-as em qualquer plataforma de vendas. Com o Shopify conectado, você também pode publicar na sua loja com um clique.",
    "onboarding.step3Tip": "Baixe para qualquer plataforma ou publique no Shopify com um clique.",
    "workspace.emptyDesc": "Envie uma foto do produto, gere imagens de cena e baixe-as para qualquer plataforma — ou publique no Shopify com um clique.",
    "publish.desc": "Baixe suas imagens para qualquer plataforma. Conecte o Shopify para publicar na sua loja com um clique. O download salva o arquivo original e não altera o tamanho nem o formato.",
    "publish.publishableHint": "A publicação com um clique envia as imagens selecionadas para a sua loja Shopify. Em qualquer outra plataforma, baixe o arquivo e envie você mesmo.",
  },
  ar: {
    "integrations.desc": "نزّل صورك لأي منصة. اربط Shopify لتنشر في متجرك بنقرة واحدة.",
    "integrations.shopifyOnly": "نشر بنقرة واحدة إلى Shopify. لأي منصة أخرى، نزّل الملف وارفعه بنفسك.",
    "integrations.connectedSuccess": "تم ربط Shopify. يمكنك نشر الصور من المشروع.",
    "integrations.connectError": "فشل ربط Shopify. تحقق من نطاق المتجر ثم أعد المحاولة.",
    "settings.platformDesc": "نزّل صورك وانشرها على أي منصة. اربط Shopify لتنشر في متجرك بنقرة واحدة.",
    "onboarding.step2Desc": "اختر أسلوبًا. نزّل الصور لأي منصة، أو اربط Shopify لتنشر بنقرة واحدة. يمكنك أيضًا التوليد دون تحديد مواصفات.",
    "onboarding.step2Tip": "اربط Shopify لتنشر بنقرة واحدة. التوليد دون مواصفات ممكن.",
    "onboarding.step3Title": "نزّل واستخدم على أي منصة",
    "onboarding.step3Desc": "نزّل صورك واستخدمها على أي منصة بيع. بعد ربط Shopify، يمكنك أيضًا النشر في متجرك بنقرة واحدة.",
    "onboarding.step3Tip": "نزّل لأي منصة، أو انشر على Shopify بنقرة واحدة.",
    "workspace.emptyDesc": "ارفع صورة المنتج، وأنشئ صور المشاهد، ثم نزّلها لأي منصة — أو انشرها على Shopify بنقرة واحدة.",
    "publish.desc": "نزّل صورك لأي منصة. اربط Shopify لتنشر في متجرك بنقرة واحدة. يحتفظ التنزيل بالملف الأصلي ولا يغيّر حجمه أو صيغته.",
    "publish.publishableHint": "ينشر النقر الواحد الصور المحددة إلى متجر Shopify. لأي منصة أخرى، نزّل الملف وارفعه بنفسك.",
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
      "Select images and platforms, publish to your store with one click",
      "这是目前唯一的一键发布渠道",
      "This is the only one-click publish path.",
      "Nothing else on this page can",
      "14 个平台一键发布",
      "14 platforms",
      "14 marketplaces",
      "TikTok 一键发布",
      "TikTok one-click publish",
      "publish to TikTok Shop",
      "出图即合规",
      "platform-ready",
      "auto-compliant",
      "100% compliant",
      "只支持 Shopify",
      "Shopify is the only store",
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
    const publishPage = source("src/app/(dashboard)/projects/[id]/publish/page.tsx");
    expect(publishPage).toContain("One-click publish sends the selected images to your Shopify store. For any other platform, download and upload it yourself.");
    expect(publishPage).not.toContain("Nothing else on this page can");

    expect(zh.common.tagline).toBe("一键闪象，万象更新");
    expect(zh.sidebar.tagline).toBe("一键闪象，万象更新");
    expect(zh.dashboard.tagline).toBe("一键闪象，万象更新");
    expect(zh.generate.slogan).toBe("一键闪象，万象更新 · Product photos. Done in a flash.");
    expect(en.common.tagline).toBe("Product Photos. Done in a Flash.");
    expect(en.sidebar.tagline).toBe("Product Photos. Done in a Flash.");
    expect(en.dashboard.tagline).toBe("Product Photos. Done in a Flash.");
    expect(en.generate.slogan).toBe("Product Photos. Done in a Flash. · 商品图，一拍即成。");

    expect(zh.landing.hero.headline).toBe("一键闪象，");
    expect(zh.landing.hero.headlineHighlight).toBe("万象更新");
    expect(zh.landing.hero.headline + zh.landing.hero.headlineHighlight).toBe("一键闪象，万象更新");
    expect(zh.landing.hero.subheadline).toBe("上传原图，选个风格，几秒钟拿到能用的电商图。下载后各平台都能用，连上 Shopify 还可一键发布。");
    expect(zh.landing.trustCloud.title).toBe("几秒出图，各平台都能用。");
    expect(zh.landing.trustCloud.subtitle).toBe("连上 Shopify，还可一键发布到店铺。");
    expect(zh.landing.trustCloud.badge).toBe("几秒出图");
    expect(zh.landing.workflow.step2.desc).toBe("挑一个风格，即可直接生成。");
    expect(zh.landing.workflow.step3.title).toBe("下载或发布");
    expect(zh.landing.workflow.step3.desc).toBe("生成完成后一键下载全套素材，连上 Shopify 还可一键发布到店铺。");

    expect(en.landing.hero.headline).toBe("Product Photos.");
    expect(en.landing.hero.headlineHighlight).toBe("Done in a Flash.");
    expect(`${en.landing.hero.headline} ${en.landing.hero.headlineHighlight}`).toBe(en.common.tagline);
    expect(en.landing.hero.headline.endsWith(" ")).toBe(false);
    expect(en.landing.hero.headlineHighlight.startsWith(" ")).toBe(false);
    expect(en.landing.hero.subheadline).toBe("Upload a product photo, pick a style, and get usable product images in seconds. Downloads work on any platform. Connect Shopify to publish to your store in one click.");
    expect(en.landing.trustCloud.title).toBe("Images in seconds. Ready for any platform.");
    expect(en.landing.trustCloud.subtitle).toBe("Connect Shopify to publish to your store in one click.");
    expect(en.landing.trustCloud.badge).toBe("Ready in seconds");
    expect(en.landing.workflow.step2.desc).toBe("Choose a look and generate right away.");
    expect(en.landing.workflow.step3.title).toBe("Download or publish");
    expect(en.landing.workflow.step3.desc).toBe("Grab the full set as a .zip. Connect Shopify to publish to your store in one click.");

    expect(zh.landing.hero.cta).toBe("免费开始创作");
    expect(zh.landing.hero.ctaSub).toBe("每月 20 积分免费额度，无需信用卡");
    expect(zh.landing.workflow.title).toBe("三步出图");
    expect(zh.landing.workflow.subtitle).toBe("从原图到可用素材，三分钟内完工");
    expect(zh.landing.workflow.step1.title).toBe("上传原图");
    expect(zh.landing.workflow.step1.desc).toBe("拖入产品照。PNG、JPG、WebP 都可以，单张不超过 20MB。");
    expect(zh.landing.workflow.step2.title).toBe("选风格");
    expect(en.landing.hero.cta).toBe("Start Free");
    expect(en.landing.hero.ctaSub).toBe("20 free credits monthly. No credit card.");
    expect(en.landing.workflow.title).toBe("Three steps to pro photos");
    expect(en.landing.workflow.subtitle).toBe("From raw shot to finished assets in under three minutes");
    expect(en.landing.workflow.step1.title).toBe("Upload");
    expect(en.landing.workflow.step1.desc).toBe("Drop your product photo. PNG, JPG, WebP — up to 20MB each.");
    expect(en.landing.workflow.step2.title).toBe("Pick a style");

    const landingClaim = [
      zh.landing.hero.headline,
      zh.landing.hero.headlineHighlight,
      zh.landing.hero.subheadline,
      zh.landing.trustCloud.title,
      zh.landing.trustCloud.subtitle,
      zh.landing.trustCloud.badge,
      zh.landing.workflow.step2.desc,
      zh.landing.workflow.step3.title,
      zh.landing.workflow.step3.desc,
      en.landing.hero.headline,
      en.landing.hero.headlineHighlight,
      en.landing.hero.subheadline,
      en.landing.trustCloud.title,
      en.landing.trustCloud.subtitle,
      en.landing.trustCloud.badge,
      en.landing.workflow.step2.desc,
      en.landing.workflow.step3.title,
      en.landing.workflow.step3.desc,
    ].join("\n");
    expect(landingClaim).not.toMatch(/14 个平台一键发布|14 platforms|14 marketplaces/);
    expect(landingClaim).not.toMatch(/TikTok 一键发布|TikTok one-click publish|publish to TikTok Shop/);
    expect(landingClaim).not.toMatch(/出图即合规|platform-ready|auto-compliant|100% compliant/);
    expect(landingClaim).not.toMatch(/只支持 Shopify|Shopify is the only store/);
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
