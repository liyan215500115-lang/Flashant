import { resolveLocale, type AppLocale } from "@/lib/locales";
import { NOT_STARTED_REASON } from "@/lib/generate/pack-timing";

const NOT_STARTED_LABEL: Record<AppLocale, string> = {
  zh: "未开始生成",
  en: "Not started",
  ja: "生成を開始していません",
  ko: "생성을 시작하지 않음",
  es: "No se inició la generación",
  fr: "Génération non commencée",
  de: "Generierung nicht gestartet",
  "pt-BR": "Geração não iniciada",
  it: "Generazione non avviata",
  ar: "لم يبدأ التوليد",
};

const RATE_LIMIT_LABEL: Record<AppLocale, string> = {
  zh: "图像服务繁忙，请稍后再试",
  en: "The image service is busy. Please try again shortly.",
  ja: "画像サービスが混み合っています。しばらくしてからもう一度お試しください。",
  ko: "이미지 서비스가 혼잡합니다. 잠시 후 다시 시도해 주세요.",
  es: "El servicio de imágenes está ocupado. Inténtalo de nuevo en unos momentos.",
  fr: "Le service d'images est occupé. Réessayez dans un instant.",
  de: "Der Bilddienst ist ausgelastet. Bitte versuchen Sie es gleich noch einmal.",
  "pt-BR": "O serviço de imagens está ocupado. Tente de novo em instantes.",
  it: "Il servizio immagini è occupato. Riprova tra poco.",
  ar: "خدمة الصور مشغولة. أعد المحاولة بعد قليل.",
};

const SAFETY_LABEL: Record<AppLocale, string> = {
  zh: "内容未通过安全检查",
  en: "This image did not pass the safety check.",
  ja: "安全性チェックを通過しませんでした。",
  ko: "안전 검사를 통과하지 못했습니다.",
  es: "Esta imagen no superó el control de seguridad.",
  fr: "Cette image n'a pas passé le contrôle de sécurité.",
  de: "Dieses Bild hat die Sicherheitsprüfung nicht bestanden.",
  "pt-BR": "Esta imagem não passou na verificação de segurança.",
  it: "Questa immagine non ha superato il controllo di sicurezza.",
  ar: "لم تجتز هذه الصورة فحص الأمان.",
};

const TIMEOUT_LABEL: Record<AppLocale, string> = {
  zh: "生成超时，请重试",
  en: "Generation timed out. Please try again.",
  ja: "生成がタイムアウトしました。もう一度お試しください。",
  ko: "생성 시간이 초과되었습니다. 다시 시도해 주세요.",
  es: "La generación agotó el tiempo. Inténtalo de nuevo.",
  fr: "La génération a expiré. Réessayez.",
  de: "Die Generierung hat das Zeitlimit überschritten. Bitte erneut versuchen.",
  "pt-BR": "A geração expirou. Tente de novo.",
  it: "La generazione è scaduta. Riprova.",
  ar: "انتهت مهلة التوليد. أعد المحاولة.",
};

const CAPTION_LABEL: Record<AppLocale, string> = {
  zh: "规格文字没有叠加上去，请重试",
  en: "The spec text could not be added. Please try again.",
  ja: "仕様テキストを重ねられませんでした。もう一度お試しください。",
  ko: "규격 문구를 올리지 못했습니다. 다시 시도해 주세요.",
  es: "No se pudo añadir el texto de la ficha. Inténtalo de nuevo.",
  fr: "Le texte de fiche n'a pas pu être ajouté. Réessayez.",
  de: "Der Spezifikationstext konnte nicht gesetzt werden. Bitte erneut versuchen.",
  "pt-BR": "Não foi possível adicionar o texto da ficha. Tente de novo.",
  it: "Non è stato possibile aggiungere il testo della scheda. Riprova.",
  ar: "تعذر إضافة نص المواصفات. أعد المحاولة.",
};

const POSTER_LABEL: Record<AppLocale, string> = {
  zh: "文字没有叠到详情图上，无字原图仍在",
  en: "The text could not be placed on the detail image. The original image is unchanged.",
  ja: "文字を詳細画像に重ねられませんでした。文字なしの元画像はそのままです。",
  ko: "상세 이미지에 글자를 올리지 못했습니다. 글자 없는 원본은 그대로입니다.",
  es: "No se pudo poner el texto en la imagen de detalle. La imagen original no cambió.",
  fr: "Le texte n'a pas pu être placé sur l'image de détail. L'image d'origine est inchangée.",
  de: "Der Text konnte nicht auf das Detailbild gesetzt werden. Das Originalbild ist unverändert.",
  "pt-BR": "Não foi possível colocar o texto na imagem de detalhe. A imagem original não mudou.",
  it: "Non è stato possibile mettere il testo sull'immagine di dettaglio. L'immagine originale è invariata.",
  ar: "تعذر وضع النص على صورة التفاصيل. الصورة الأصلية لم تتغير.",
};

const GLYPH_LABEL: Record<AppLocale, string> = {
  zh: "缺字，文字没有叠到详情图上。无字原图仍在。",
  en: "A glyph is missing, so the text was not placed. The original image is unchanged.",
  ja: "文字がないため、詳細画像に文字を重ねられませんでした。文字なしの元画像はそのままです。",
  ko: "글리프가 없어 상세 이미지에 글자를 올리지 못했습니다. 글자 없는 원본은 그대로입니다.",
  es: "Falta un glifo, así que el texto no se colocó. La imagen original no cambió.",
  fr: "Un glyphe manque, donc le texte n'a pas été placé. L'image d'origine est inchangée.",
  de: "Eine Glyphe fehlt, daher wurde der Text nicht gesetzt. Das Originalbild ist unverändert.",
  "pt-BR": "Falta um glifo, então o texto não foi colocado. A imagem original não mudou.",
  it: "Manca un glifo, quindi il testo non è stato messo. L'immagine originale è invariata.",
  ar: "هناك حرف ناقص، لذا لم يُوضع النص. الصورة الأصلية لم تتغير.",
};

const NO_OUTPUT_LABEL: Record<AppLocale, string> = {
  zh: "模型没有返回图片。",
  en: "The model did not return an image.",
  ja: "モデルから画像が返りませんでした。",
  ko: "모델이 이미지를 반환하지 않았습니다.",
  es: "El modelo no devolvió ninguna imagen.",
  fr: "Le modèle n'a renvoyé aucune image.",
  de: "Das Modell hat kein Bild zurückgegeben.",
  "pt-BR": "O modelo não devolveu nenhuma imagem.",
  it: "Il modello non ha restituito alcuna immagine.",
  ar: "لم يُرجع النموذج أي صورة.",
};

const INVALID_IMAGE_LABEL: Record<AppLocale, string> = {
  zh: "图片地址无效，无法提交给模型。请重新上传产品图，或关闭风格锁定后再试。",
  en: "The image address is not valid, so it was not sent to the model. Upload the product image again, or turn off style lock and try again.",
  ja: "画像のアドレスが無効なため、モデルに送れませんでした。商品画像をアップロードし直すか、スタイル固定をオフにしてください。",
  ko: "이미지 주소가 올바르지 않아 모델에 보내지 못했습니다. 제품 이미지를 다시 올리거나 스타일 고정을 끄고 다시 시도해 주세요.",
  es: "La dirección de la imagen no es válida, así que no se envió al modelo. Vuelve a subir la foto del producto o desactiva el bloqueo de estilo.",
  fr: "L'adresse de l'image n'est pas valide, elle n'a donc pas été envoyée au modèle. Importez à nouveau la photo du produit, ou désactivez le verrouillage de style.",
  de: "Die Bildadresse ist ungültig und wurde nicht an das Modell gesendet. Laden Sie das Produktbild erneut hoch oder schalten Sie die Stilsperre aus.",
  "pt-BR": "O endereço da imagem não é válido, então ela não foi enviada ao modelo. Envie a foto do produto de novo ou desative o bloqueio de estilo.",
  it: "L'indirizzo dell'immagine non è valido, quindi non è stato inviato al modello. Carica di nuovo la foto del prodotto oppure disattiva il blocco dello stile.",
  ar: "عنوان الصورة غير صالح، لذا لم يُرسل إلى النموذج. أعد رفع صورة المنتج أو أوقف قفل الأسلوب.",
};

const GENERIC_LABEL: Record<AppLocale, string> = {
  zh: "生成失败，请重试",
  en: "Generation failed. Please try again.",
  ja: "生成に失敗しました。もう一度お試しください。",
  ko: "생성에 실패했습니다. 다시 시도해 주세요.",
  es: "La generación falló. Inténtalo de nuevo.",
  fr: "La génération a échoué. Réessayez.",
  de: "Die Generierung ist fehlgeschlagen. Bitte erneut versuchen.",
  "pt-BR": "A geração falhou. Tente de novo.",
  it: "Generazione non riuscita. Riprova.",
  ar: "فشل التوليد. أعد المحاولة.",
};

type FailureKind = "not_started" | "rate_limit" | "safety" | "timeout" | "caption" | "poster" | "glyph" | "no_output" | "invalid_image" | "generic" | "raw";

function failureKind(reason: string): FailureKind {
  const text = reason.replace(/(?:\s+Generation credits were refunded\.)+$/gi, "").trim();
  if (/^no outputs? from (?:provider|replicate)$/i.test(text) || /^no_output$/i.test(text)) return "no_output";
  if (
    text === "invalid_product_image"
    || /neither an http\(s\) URL nor a base64-encoded image/i.test(text)
  ) return "invalid_image";
  if (text === "caption_glyphs_missing") return "glyph";
  if (text === "poster_overlay_failed" || text === "poster_not_persisted" || text === "poster_source_unavailable") return "poster";
  if (text === "caption_overlay_failed" || text === "caption_not_persisted") return "caption";
  if (text === NOT_STARTED_REASON) return "not_started";
  if (/\bprediction_timeout\b/i.test(text)) return "timeout";
  if (/\bE005\b/i.test(text) || /flagged as sensitive/i.test(text)) return "safety";
  if (/\b429\b/.test(text) || /rate limit/i.test(text) || /throttl/i.test(text) || /retry_after/i.test(text)) {
    return "rate_limit";
  }
  if (/replicate api error/i.test(text) || /\{[\s\S]*"[^"]+"\s*:/.test(text)) return "generic";
  return "raw";
}

/**
 * User-facing failure text. Stored codes stay in the database.
 * not_started, rate limits, safety flags, timeouts, and provider JSON are not shown raw.
 */
export function packFailureReasonLabel(reason: string, locale?: string): string {
  const code = resolveLocale(locale);
  const kind = failureKind(reason);
  if (kind === "not_started") return NOT_STARTED_LABEL[code];
  if (kind === "rate_limit") return RATE_LIMIT_LABEL[code];
  if (kind === "safety") return SAFETY_LABEL[code];
  if (kind === "timeout") return TIMEOUT_LABEL[code];
  if (kind === "caption") return CAPTION_LABEL[code];
  if (kind === "poster") return POSTER_LABEL[code];
  if (kind === "glyph") return GLYPH_LABEL[code];
  if (kind === "no_output") return NO_OUTPUT_LABEL[code];
  if (kind === "invalid_image") return INVALID_IMAGE_LABEL[code];
  if (kind === "generic") return GENERIC_LABEL[code];
  return reason;
}

export interface PackCreditCounts {
  completed: number;
  requested: number;
  /** Credits kept for shots that were stored. */
  creditsCharged: number;
  /** Debits that were reversed because that shot failed. */
  creditsRefunded: number;
  /** Failed shots that never took a debit. */
  notCharged: number;
  /** Failed shots that were debited and could not be reversed. */
  unrefunded?: number;
  locale?: string;
}

interface PackCreditView {
  completed: number;
  requested: number;
  charged: number;
  refunded: number;
  notCharged: number;
  unrefunded: number;
  failed: number;
}

function viewOf(input: PackCreditCounts): PackCreditView {
  const completed = Math.max(0, Math.floor(input.completed));
  const requested = Math.max(completed, Math.floor(input.requested));
  return {
    completed,
    requested,
    charged: Math.max(0, Math.floor(input.creditsCharged)),
    refunded: Math.max(0, Math.floor(input.creditsRefunded)),
    notCharged: Math.max(0, Math.floor(input.notCharged)),
    unrefunded: Math.max(0, Math.floor(input.unrefunded ?? 0)),
    failed: Math.max(0, requested - completed),
  };
}

function joinFailure(locale: AppLocale, view: PackCreditView): string {
  const { failed, refunded, notCharged, unrefunded } = view;
  if (failed <= 0) return "";
  if (locale === "zh") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`已退回 ${refunded} 积分`);
    if (notCharged > 0) bits.push(`${notCharged} 张未扣费`);
    if (unrefunded > 0) bits.push(`${unrefunded} 积分扣费未能退回`);
    return bits.length > 0
      ? `未成功 ${failed} 张：${bits.join("，")}`
      : `未成功 ${failed} 张`;
  }
  if (locale === "ja") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`${refunded} 返還`);
    if (notCharged > 0) bits.push(`${notCharged} 枚は未課金`);
    if (unrefunded > 0) bits.push(`${unrefunded} は返還できませんでした`);
    return bits.length > 0 ? `失敗 ${failed} 枚：${bits.join("、")}` : `失敗 ${failed} 枚`;
  }
  if (locale === "ko") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`${refunded} 환불`);
    if (notCharged > 0) bits.push(`${notCharged}장은 차감되지 않음`);
    if (unrefunded > 0) bits.push(`${unrefunded}은 환불되지 않음`);
    return bits.length > 0 ? `실패 ${failed}장: ${bits.join(", ")}` : `실패 ${failed}장`;
  }
  if (locale === "es") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`${refunded} reembolsado${refunded === 1 ? "" : "s"}`);
    if (notCharged > 0) bits.push(`${notCharged} sin cargo`);
    if (unrefunded > 0) bits.push(`${unrefunded} no reembolsado${unrefunded === 1 ? "" : "s"}`);
    return bits.length > 0 ? `${failed} fallaron: ${bits.join(", ")}` : `${failed} fallaron`;
  }
  if (locale === "fr") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`${refunded} remboursé${refunded === 1 ? "" : "s"}`);
    if (notCharged > 0) bits.push(`${notCharged} non débité${notCharged === 1 ? "" : "s"}`);
    if (unrefunded > 0) bits.push(`${unrefunded} non remboursé${unrefunded === 1 ? "" : "s"}`);
    return bits.length > 0 ? `${failed} échec${failed === 1 ? "" : "s"} : ${bits.join(", ")}` : `${failed} échec${failed === 1 ? "" : "s"}`;
  }
  if (locale === "de") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`${refunded} erstattet`);
    if (notCharged > 0) bits.push(`${notCharged} nicht berechnet`);
    if (unrefunded > 0) bits.push(`${unrefunded} nicht erstattet`);
    return bits.length > 0 ? `${failed} fehlgeschlagen: ${bits.join(", ")}` : `${failed} fehlgeschlagen`;
  }
  if (locale === "pt-BR") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`${refunded} reembolsado${refunded === 1 ? "" : "s"}`);
    if (notCharged > 0) bits.push(`${notCharged} não cobrado${notCharged === 1 ? "" : "s"}`);
    if (unrefunded > 0) bits.push(`${unrefunded} não reembolsado${unrefunded === 1 ? "" : "s"}`);
    return bits.length > 0 ? `${failed} falharam: ${bits.join(", ")}` : `${failed} falharam`;
  }
  if (locale === "it") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`${refunded} rimborsat${refunded === 1 ? "o" : "i"}`);
    if (notCharged > 0) bits.push(`${notCharged} non addebitat${notCharged === 1 ? "a" : "e"}`);
    if (unrefunded > 0) bits.push(`${unrefunded} non rimborsat${unrefunded === 1 ? "o" : "i"}`);
    return bits.length > 0 ? `${failed} non riuscite: ${bits.join(", ")}` : `${failed} non riuscite`;
  }
  if (locale === "ar") {
    const bits: string[] = [];
    if (refunded > 0) bits.push(`أُعيد ${refunded}`);
    if (notCharged > 0) bits.push(`لم يُخصم ${notCharged}`);
    if (unrefunded > 0) bits.push(`تعذر إرجاع ${unrefunded}`);
    return bits.length > 0 ? `فشل ${failed}: ${bits.join("، ")}` : `فشل ${failed}`;
  }
  const bits: string[] = [];
  if (refunded > 0) bits.push(`refunded ${refunded}`);
  if (notCharged > 0) bits.push(`${notCharged} not charged`);
  if (unrefunded > 0) bits.push(`${unrefunded} not refunded`);
  return bits.length > 0 ? `${failed} failed: ${bits.join(", ")}` : `${failed} failed`;
}

function headLine(locale: AppLocale, view: PackCreditView): string {
  const { completed, requested, charged } = view;
  if (locale === "zh") return `已完成 ${completed}/${requested}，实际扣费 ${charged} 积分`;
  if (locale === "ja") return `${completed}/${requested} 完了、実際の消費は ${charged} クレジット`;
  if (locale === "ko") return `${completed}/${requested} 완료, 실제 차감 ${charged} 크레딧`;
  if (locale === "es") return `Completadas ${completed}/${requested}, se cobraron ${charged} créditos`;
  if (locale === "fr") return `${completed}/${requested} terminées, ${charged} crédit${charged === 1 ? "" : "s"} débité${charged === 1 ? "" : "s"}`;
  if (locale === "de") return `${completed}/${requested} fertig, ${charged} Credits berechnet`;
  if (locale === "pt-BR") return `${completed}/${requested} concluídas, ${charged} créditos cobrados`;
  if (locale === "it") return `${completed}/${requested} completate, addebitati ${charged} crediti`;
  if (locale === "ar") return `اكتمل ${completed}/${requested}، وتم خصم ${charged}`;
  const unit = charged === 1 ? "credit" : "credits";
  return `Completed ${completed}/${requested}, charged ${charged} ${unit}`;
}

/**
 * Partial packs must say what was charged, what was refunded, and what was
 * never debited. A refund count alone hides shots that had not started.
 */
export function formatPackCreditSummary(input: PackCreditCounts): string {
  const locale = resolveLocale(input.locale);
  const view = viewOf(input);
  const failure = joinFailure(locale, view);
  const head = headLine(locale, view);
  if (!failure) return head;
  const separator = locale === "zh" || locale === "ja" ? "。" : ". ";
  return `${head}${separator}${failure}`;
}

export function formatPackCreditSummaryFromPayload(
  data: {
    requested?: unknown;
    completed?: unknown;
    creditsCharged?: unknown;
    creditsRefunded?: unknown;
    creditsNotCharged?: unknown;
    failed?: unknown;
  },
  fallback: { requested: number; completed?: number },
  locale?: string,
): string {
  const failed = Array.isArray(data.failed)
    ? data.failed as Array<{ charged?: boolean; creditsRefunded?: boolean }>
    : [];
  const notCharged = typeof data.creditsNotCharged === "number"
    ? data.creditsNotCharged
    : failed.filter((shot) => shot?.charged === false).length;
  const unrefunded = failed.filter((shot) => shot?.charged === true && shot?.creditsRefunded !== true).length;
  return formatPackCreditSummary({
    completed: typeof data.completed === "number" ? data.completed : (fallback.completed ?? 0),
    requested: typeof data.requested === "number" ? data.requested : fallback.requested,
    creditsCharged: typeof data.creditsCharged === "number" ? data.creditsCharged : 0,
    creditsRefunded: typeof data.creditsRefunded === "number" ? data.creditsRefunded : 0,
    notCharged,
    unrefunded,
    locale,
  });
}
