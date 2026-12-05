import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import de from "../../messages/de.json";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import fr from "../../messages/fr.json";
import itMessages from "../../messages/it.json";
import ja from "../../messages/ja.json";
import ko from "../../messages/ko.json";
import ptBR from "../../messages/pt-BR.json";
import zh from "../../messages/zh.json";

const LOCALES = [
  ["zh", zh, ["免费", "专业版", "商务版", "企业版"], ["20 积分", "300 积分", "1000 积分", "3000 积分"], "约 ¥5–7 / SKU"],
  ["en", en, ["Free", "Pro", "Business", "Enterprise"], ["20 credits", "300 credits", "1000 credits", "3000 credits"], "~$0.70–1 / SKU"],
  ["ar", ar, ["مجاني", "احترافي", "أعمال", "مؤسسة"], ["20", "300", "1000", "3000"], "0.70–1"],
  ["de", de, ["Kostenlos", "Profi", "Geschäft", "Unternehmen"], ["20 Credits", "300 Credits", "1000 Credits", "3000 Credits"], "0,70–1"],
  ["es", es, ["Gratis", "Pro", "Negocios", "Empresa"], ["20 créditos", "300 créditos", "1000 créditos", "3000 créditos"], "0,70–1"],
  ["fr", fr, ["Gratuit", "Pro", "Affaires", "Entreprise"], ["20 crédits", "300 crédits", "1000 crédits", "3000 crédits"], "0,70–1"],
  ["it", itMessages, ["Gratis", "Pro", "Business", "Aziendale"], ["20 crediti", "300 crediti", "1000 crediti", "3000 crediti"], "0,70–1"],
  ["ja", ja, ["無料", "プロ", "ビジネス", "エンタープライズ"], ["20クレジット", "300クレジット", "1000クレジット", "3000クレジット"], "0.70–1"],
  ["ko", ko, ["무료", "프로", "비즈니스", "엔터프라이즈"], ["20크레딧", "300크레딧", "1000크레딧", "3000크레딧"], "0.70–1"],
  ["pt-BR", ptBR, ["Grátis", "Pro", "Negócios", "Empresarial"], ["20 créditos", "300 créditos", "1000 créditos", "3000 créditos"], "0,70–1"],
] as const;

describe("plan pricing copy", () => {
  it("keeps plan names, credit grants, and the SKU price in sync across ten locales", () => {
    expect(LOCALES).toHaveLength(10);
    for (const [, messages, names, grants, roi] of LOCALES) {
      const plans = messages.landing.pricing.plans;
      expect([plans.free.name, plans.pro.name, plans.business.name, plans.enterprise.name]).toEqual([...names]);
      expect(new Set(names).size).toBe(4);
      expect(plans.free.feature1).toContain(grants[0]);
      expect(plans.pro.feature1).toContain(grants[1]);
      expect(plans.business.feature1).toContain(grants[2]);
      expect(plans.enterprise.feature1).toContain(grants[3]);
      expect(messages.landing.roi.rows.cost.new).toContain(roi);
      expect(messages.landing.roi.winner).not.toMatch(/0\.50|3\.50|0,50/);
      expect(messages.generate.chargePreview).toContain("{credits}");
      expect(messages.studio.packChargePreview).toContain("{credits}");
      expect(`${messages.generate.chargePreview} ${messages.studio.packChargePreview} ${plans.free.feature1}`).not.toMatch(/1K|2K/);
    }
    expect(zh.landing.hero.ctaSub).toBe("每月 20 积分免费额度，无需信用卡");
    expect(en.landing.hero.ctaSub).toBe("20 free credits monthly. No credit card.");
    expect(zh.landing.hero.ctaSub).not.toContain("次");
    for (const [, messages] of LOCALES) {
      expect(messages.landing.hero.ctaSub).toMatch(/20/);
      expect(messages.landing.hero.ctaSub).not.toMatch(/(^|\D)10(\D|$)/);
    }
    expect(zh.landing.pricing.plans.free.feature1).not.toContain("次");
    expect(zh.generate.chargePreview).toContain("积分");
  });
});
