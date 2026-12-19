/** Short enhance directions. Pack assembly uses the longer shot templates. */
export const DETAIL_TYPE_DIRECTION_EN: Record<string, string> = {
  in_use:
    "Medium-close in-use shot with true category usage insert; the product is being used; person when required. Background, tabletop, lighting, and color tone match the rest of the pack. Not a packaging still life.",
  lifestyle:
    "Wider use environment than in-use; product readable; wider framing. The same background, tabletop, lighting, and color tone as the rest of the pack.",
  scene_atmosphere:
    "Atmosphere hero: the product alone is the main subject; framing distinct from in-use and lifestyle. The same background, tabletop, lighting, and color tone as the rest of the pack.",
  detail:
    "Material/structure macro only. Visible ground and light follow the selected style. Not a wide scene.",
  multi_angle:
    "Single-frame alternate angle on the selected style's background; no collage/grid; no invented marks.",
  flatlay:
    "Overhead flat lay on the selected style's surface. Not a different tabletop from the rest of the pack.",
  color_variants:
    "Merchandising displays of this SKU on the selected style's background.",
  selling_points:
    "Hero plate on the selected style's background. Empty space for a two-line title, one line under it, and three short selling points in a row. No series name. No bottom bar. Do not draw text.",
  material:
    "Macro material texture on the selected style's ground; empty space for overlay; no drawn text.",
  size:
    "Product with a real scale reference on the selected style's ground; empty space for overlay; no drawn text.",
  craft:
    "Workmanship still life on the selected style's surface; empty space for overlay; no drawn text.",
  compare:
    "Split compare. Both sides share the selected style background. Contrast is angle or finish, not one white side and one styled side. No drawn text.",
  brand_story:
    "Premium unboxing of this product body; only real packaging from source; no invented accessories.",
  gift_accessory:
    "Product with only real accessories from source or copy; clean inventory layout.",
};

export const DETAIL_TYPE_DIRECTION_ZH: Record<string, string> = {
  in_use: "使用中·中近景，产品正在被使用，该有人时有人。背景、台面、光线和色调与整组相同。禁止包装静物充数。",
  lifestyle: "使用场景·比使用中更宽的使用环境；构图更宽。背景、台面、光线和色调与整组相同。",
  scene_atmosphere: "场景氛围·产品单独作主体；机位区别于使用中与使用场景。背景、台面、光线和色调与整组相同。",
  detail: "细节特写·只做材质结构微距。可见台面和光线跟所选风格。不要拉成宽场景。",
  multi_angle: "多角度·所选风格背景上的单帧另一机位；禁止拼贴宫格；不加原图没有的标。",
  flatlay: "平铺·在所选风格的台面上俯拍。不要换成另一张桌子。",
  color_variants: "颜色款式·在所选风格背景上陈列本 SKU。",
  selling_points: "核心卖点·背景跟所选风格。留空给两行标题、标题下一行和底部并排的三个卖点。不要系列名。不要底栏。禁止自绘字。",
  material: "材质成分·材质微距，台面跟所选风格；预留叠字；禁止自绘字。",
  size: "尺寸参考·产品加真实参照物，台面跟所选风格；预留叠字；禁止自绘字。",
  craft: "制作工艺·工艺静物，台面跟所选风格；预留叠字；禁止自绘字。",
  compare: "效果对比·左右同一风格背景。对比的是机位或完成度，不是一边白底一边风格底。禁止自绘字。",
  brand_story: "品牌故事·本产品开箱；包装仅来自原图；不发明配件。",
  gift_accessory: "配件赠品·仅原图或文案中的配件；干净清单布局。",
};
