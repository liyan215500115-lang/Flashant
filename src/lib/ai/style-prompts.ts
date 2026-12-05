/** Static style-picker prompts. Exact copies are not sent to Creem moderation. */
export interface StylePrompt {
  key: string;
  zh: string;
  en: string;
  prompt: string;
  promptZh: string;
  promptFlux: string;
  promptFluxZh: string;
}

export const STYLE_PROMPTS: StylePrompt[] = [
  { key: "white", zh: "纯白底", en: "White BG",
    prompt: "Commercial product photography on a seamless pure white backdrop. Product centered, comfortably framed with breathing room — not forced to fill most of the frame. Even soft studio lighting near daylight color temperature, gentle key-to-fill balance for quiet dimensionality. Natural soft ground-contact shadow only; no floating look, no hard cutout edge. No props, no text, no watermarks, no color cast, no lens flare. Photoreal packshot of a real product — not a 3D render, not plastic-smooth CGI.",
    promptZh: "商业产品摄影，纯白无缝背景。产品居中，留足呼吸空间，不要强行占满画面。 均匀柔和棚灯，接近日光色温，主辅光比克制，只做出轻微立体感。 仅保留自然着地淡影，无漂浮感，无硬抠边。 无道具、无文字、无水印、无偏色、无炫光。 真实商品实拍白底图，不是三维渲染，不是塑料感 CGI。",
    promptFlux: "Pure white seamless background, product centered with a soft natural ground shadow, even soft studio light, clean commercial packshot. Keep the product identical to the reference image, only place it on a pure white background.",
    promptFluxZh: "纯白无缝背景，产品居中带自然着地淡影，柔和均匀棚灯，干净商业白底图。保持产品与参考图完全一致，仅换成纯白背景。" },

  { key: "scene", zh: "场景图", en: "Lifestyle",
    prompt: "Lifestyle product photography in a bright, lived-in interior or an environment that fits the product category. Natural window daylight as the key light, warm-neutral tones, soft real shadows. Product is the clear hero — sharp and readable — while the surrounding space stays gently soft. Atmosphere feels used and believable, not a sterile empty stage. Do not invent marketing text. Photoreal still, not a render.",
    promptZh: "生活方式产品摄影：明亮、有生活痕迹的室内，或与品类相称的真实环境。 以自然窗光作主光，暖中性色调，阴影柔软真实。 产品是明确主角——清晰可读，周围空间可适度柔化。 氛围像被用过的地方，不是空台空场。 不要自绘营销字。真实实拍，不是渲染。",
    promptFlux: "Bright lived-in interior or a fitting real environment, natural window daylight, warm-neutral tones, soft depth, product as clear hero. Keep the product identical to the reference image, only change the surroundings to this lifestyle setting.",
    promptFluxZh: "明亮有生活感的室内或相称真实环境，自然窗光，暖中性色调，浅景深，产品作主角。保持产品与参考图完全一致，仅将环境换成此生活场景。" },

  { key: "in_use", zh: "模特图", en: "Model",
    prompt: "Authentic lifestyle photography with one real person naturally interacting with the product. Interaction should fit the item — wearing, applying, placing, holding, or using — not a stiff catalog pose. Soft diffused daylight, relaxed real setting. Focus on the product and the interaction; the person's face may stay softly out of focus when the product is the hero. Product remains first visual priority. Photoreal, everyday realness — not fashion-drama.",
    promptZh: "真实生活方式摄影：一位真人自然与产品互动。 互动方式随商品而定——佩戴、涂抹、摆放、握持或使用，不要僵硬手持摆拍。 柔和漫射日光，松弛真实环境。焦点在产品与互动处；产品作主角时面部可柔焦。 产品仍是第一视觉焦点。照片级日常真实感，不要时装大片距离感。",
    promptFlux: "One real person naturally interacting with the product in a way that fits the item, candid moment, soft daylight, product as first focus with face softly soft-focused. Keep the product identical to the reference image while adding a real person interacting with it.",
    promptFluxZh: "一位真人按商品自然互动（佩戴、涂抹、摆放或使用），抓拍瞬间，柔日光，产品第一焦点，面部可柔焦。添加与产品互动的真人，同时保持产品与参考图完全一致。" },

  { key: "angles", zh: "多角度", en: "Angles",
    prompt: "Commercial product photography of the same item from one alternate clear angle — for example a three-quarter view or a side angle that reveals structure — on a seamless pure white background. Same even studio lighting and color as a standard white packshot. Single frame only: do not collage front, side, and top views into one grid. No angle labels, no text overlays. Photoreal, not a render.",
    promptZh: "同一商品的另一个清楚角度商业摄影——例如四分之三侧或能看清结构的侧面——纯白无缝背景。 灯光与色温与标准白底主图同一套，均匀棚灯。 单帧一张，不要把正面/侧面/俯视拼成宫格。 无角度标签、无文字叠层。真实实拍，不是渲染。",
    promptFlux: "Same product from one alternate clear angle such as three-quarter or structural side view, pure white background, consistent even studio light, single frame not a multi-view grid. Keep the product identical to the reference image, only change the camera angle on white.",
    promptFluxZh: "同一商品换一个清楚角度（如四分之三侧或结构侧面），纯白背景，同一套均匀棚灯，单帧非宫格。保持产品与参考图完全一致，仅在白底上改变拍摄角度。" },

  { key: "marble", zh: "奢华风", en: "Luxury",
    prompt: "Premium editorial product photography. Product rests on a refined stone or dark wood-grain surface — veined stone, travertine, or fine dark timber — not locked to one marble type. Single soft directional key light from upper left, sculptural depth and a long quiet shadow. Generous negative space, desaturated warm-neutral palette. Any accents stay far, tiny, and heavily soft — never competing with the product. No brand names, no marketing text. Photoreal luxury still.",
    promptZh: "高端编辑级产品摄影。产品置于高级石材或暗色木纹台面气质——带纹石材、洞石或细纹深色木材均可，不要锁死某一种大理石。 左上方单一定向柔光，雕塑感层次与修长淡影。 大量留白，低饱和暖中性色调。 点缀若有也须极远极小并大幅虚化，绝不抢戏。 不点名品牌，不写营销字。真实奢华静物。",
    promptFlux: "Product on a refined stone or dark wood-grain surface, soft directional light from upper left, generous negative space, desaturated warm neutrals, quiet luxury editorial mood. Keep the product identical to the reference image, only change the surface and lighting to this premium look.",
    promptFluxZh: "产品置于高级石材或暗色木纹台面，左上柔定向光，大量留白，低饱和暖中性，克制奢华编辑感。保持产品与参考图完全一致，仅换成此高级台面与灯光。" },

  { key: "natural", zh: "户外自然", en: "Natural",
    prompt: "Outdoor golden-hour product photography. Warm late-day sunlight, long soft shadows, gentle atmosphere. Natural material surroundings — stone, timber, earth, foliage, or similar outdoor textures as a material family, not locked to one prop. Product remains the hero and fully sharp; background can fall soft. Organic, airy, photoreal — not postcard CGI, no marketing text.",
    promptZh: "黄金时段户外产品摄影。傍晚暖阳、修长柔影、轻薄氛围。 自然环境材质——石、木、土、植或同类户外质感，作为一类环境气质，不要锁死单一道具。 产品仍是主角且清晰；背景可柔。 有机透气的真实实拍，不要明信片合成感，不要营销字。",
    promptFlux: "Outdoor golden-hour light, warm sun, soft long shadows, natural material surroundings, product sharp as hero with softly softened background. Keep the product identical to the reference image, only place it in this golden-hour outdoor setting.",
    promptFluxZh: "黄金时段户外暖阳，柔长影，自然材质环境，产品锐利作主角，背景轻柔。保持产品与参考图完全一致，仅换成黄金时段户外场景。" },

  { key: "cosy", zh: "温馨家", en: "Cosy",
    prompt: "Warm home-interior product photography. Soft window light filtered through sheer fabric, cosy domestic materials — linen, wood, ceramic tones — as a tactile palette, not a fixed prop checklist. Product sits naturally in the lived corner as the clear subject. Warm mid tones, quiet shadows, inviting and unforced. Photoreal, no marketing text.",
    promptZh: "温馨家居产品摄影。纱帘滤过的柔和窗光，棉麻、木、陶一类家居触感作为材质气质，不要堆固定道具清单。 产品自然落在被用过的生活角落，仍是明确主体。 暖中调、安静阴影，亲切不做作。真实实拍，无营销字。",
    promptFlux: "Warm home interior, soft window light through sheer curtain, linen wood ceramic material mood, product as clear subject in a lived corner. Keep the product identical to the reference image, only change the setting to this cosy home atmosphere.",
    promptFluxZh: "温馨家居，纱帘窗光，棉麻木陶质感，产品在生活角落作清晰主体。保持产品与参考图完全一致，仅换成此温馨家居氛围。" },

  { key: "dark_moody", zh: "暗调高级", en: "Dark Moody",
    prompt: "Dark moody product photography. Deep charcoal or near-black field, one dramatic key light shaping the form, sculptural shadows with clear falloff. A faint opposite rim may separate the silhouette, but keep it subtle — never flare that eats the product. Rich blacks, controlled highlights, quiet luxury still. Photoreal, no text.",
    promptZh: "暗调高级产品摄影。深炭黑或近黑场地，一盏戏剧性主光塑造形体，阴影雕塑感分明。 对侧可有极弱轮廓光分离剪影，但必须克制——不要炫光把产品吃掉。 浓黑、可控高光、安静奢华静物。真实实拍，无文字。",
    promptFlux: "Deep dark background, one dramatic key light with sculptural shadows, controlled highlights, product fully readable — no flare eating the form. Keep the product identical to the reference image, only change to this dark moody lighting and field.",
    promptFluxZh: "深暗背景，一盏戏剧主光与雕塑感阴影，高光可控，产品清晰可读，无炫光吞形。保持产品与参考图完全一致，仅换成此暗调灯光与场地。" },

  { key: "cyberpunk", zh: "赛博朋克", en: "Cyberpunk",
    prompt: "Cyberpunk environment around a real product. Wet dark reflective surface, neon-tinged ambient rim light in cool cyan and magenta hues wrapping the edges — atmosphere only. Product stays a real photographed object: shape, color, material, and markings unchanged and fully readable; neon must not swallow or recolor the product. Subtle mist or distant glow allowed in the far field. Photoreal product, cinematic environment, no text.",
    promptZh: "赛博朋克只改环境：湿暗反光表面，青与品红霓虹氛围轮廓光轻裹边缘——仅氛围。 产品仍是真实实拍物体：形状、颜色、材质与标识不变且清晰可读；霓虹不得吞掉或改色产品。 远景可有轻雾或远处光晕。产品写实，环境电影感，无文字。",
    promptFlux: "Wet dark reflective surface, cyan-magenta neon ambient rim light as atmosphere only, product stays fully real and readable, not swallowed by neon. Keep the product identical to the reference image, only change the environment to this neon-lit cyberpunk setting.",
    promptFluxZh: "湿暗反光表面，青品红霓虹氛围轮廓光仅作环境，产品保持真实清晰，不被霓虹吞掉。保持产品与参考图完全一致，仅换成此霓虹赛博环境。" },

  { key: "canvas", zh: "画布风", en: "Canvas",
    prompt: "Art-studio product photography. THE PRODUCT ITSELF STAYS FULLY PHOTOREAL AND UNCHANGED — identical shape, color, material, and every detail to the reference. Only the surface and background shift to canvas or watercolor atmosphere: textured paper or raw linen underfoot, soft abstract pigment washes behind. Soft north-window-like light. Never paint, illustrate, or stylize the product itself.",
    promptZh: "画室感产品摄影。产品本身完全实拍不变——形状、颜色、材质与每个细节与参考一致。 只有台面与背景换成画布或水彩氛围：纹理纸或原色亚麻台面，后方柔和抽象颜料渲染。 柔和北窗感光线。禁止把产品画成插画或水彩物。",
    promptFlux: "Textured canvas or watercolor-paper surface and soft abstract pigment washes behind only; product stays fully photoreal and unchanged. Soft studio window light. Keep the product identical to the reference image, only change the surface and background to this canvas mood.",
    promptFluxZh: "仅台面与背景为画布或水彩纸纹理与柔和抽象颜料氛围，产品完全实拍不变，柔窗光。保持产品与参考图完全一致，仅将台面背景换成画布氛围。" },

  { key: "kawaii", zh: "卡通风", en: "Kawaii",
    prompt: "Soft pastel product photography. THE PRODUCT ITSELF STAYS FULLY PHOTOREAL AND UNCHANGED — identical shape, color, material, and every detail to the reference. Only the atmosphere shifts: gentle candy-pastel field, soft diffused light, restrained cute mood. Keep decorative accents minimal and far from competing with the product. Never turn the product into a cartoon, toy, mascot, or illustration.",
    promptZh: "柔粉彩产品摄影。产品本身完全实拍不变——形状、颜色、材质与每个细节与参考一致。 只改氛围：柔和粉彩色场、漫射柔光、节制可爱感。 装饰点缀极少且不抢戏。 禁止把产品变成卡通、公仔、吉祥物或插画。",
    promptFlux: "Soft candy-pastel field, diffused gentle light, restrained cute atmosphere around a fully photoreal product. Keep the product identical to the reference image, only change the background mood to this soft pastel kawaii look — never cartoonize the product.",
    promptFluxZh: "柔和粉彩色场与漫射柔光，节制可爱氛围环绕完全实拍的产品。保持产品与参考图完全一致，仅将背景氛围换成柔粉可爱风——禁止把产品卡通化。" },

  { key: "infographic", zh: "信息图", en: "Infographic",
    prompt: "Clean e-commerce product plate prepared for later text overlay. Product sharp and well lit on a pure white or very light neutral ground. Leave a clear empty region on one side or below for post-production copy — do not draw marketing text, icon labels, feature lists, or angle captions in the image. Quiet composition, ample clean space, photoreal product only.",
    promptZh: "为事后叠字准备的干净电商产品板。 产品在纯白或极浅中性底上清晰、布光干净。 一侧或下方留出明确空白供后期叠文案——画面内不要自绘营销字、图标字、卖点列表或角度标签。 构图安静、留白充足，只有真实产品。",
    promptFlux: "Clean white or light ground, product sharp and well lit, clear empty space on one side or below for later text overlay — no drawn text or icons in frame. Keep the product identical to the reference image, place it with reserved blank space for post-production copy.",
    promptFluxZh: "干净白底或浅底，产品清晰布光，一侧或下方留出空白供事后叠字——画面内无自绘文字或图标。保持产品与参考图完全一致，并预留后期文案空白。" },

];


/** Every canned style string, including the bria variant with the identity clause removed. */
export function stylePromptFragments(): string[] {
  const fragments: string[] = [];
  for (const style of STYLE_PROMPTS) {
    fragments.push(style.prompt, style.promptZh, style.promptFlux, style.promptFluxZh);
    const briaEn = style.promptFlux.replace(/Keep the product identical to the reference image,?\s*/i, "");
    const briaZh = style.promptFluxZh.replace(/保持产品与参考图完全一致[，,]?\s*/g, "");
    if (briaEn !== style.promptFlux) fragments.push(briaEn);
    if (briaZh !== style.promptFluxZh) fragments.push(briaZh);
  }
  return fragments;
}
