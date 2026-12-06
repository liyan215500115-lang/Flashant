/**
 * Files read from assets/fonts at request time.
 * Next's output tracing does not follow these readFileSync paths, so each
 * route that loads them must list the same files here.
 *
 * Poster faces match src/lib/poster/fonts.ts, including optional Noto Sans CJK SC
 * files that are skipped when absent. Spec captions match src/lib/spec-caption.ts
 * and are already inside the poster set.
 */
const POSTER_AND_CAPTION_FONT_FILES = [
  "NotoSans-Bold.ttf",
  "NotoSans-Regular.ttf",
  "NotoSansCJKsc-Bold.otf",
  "NotoSansCJKsc-Regular.otf",
  "NotoSansJP-Bold.ttf",
  "NotoSansJP-Regular.ttf",
  "NotoSansKR-Bold.ttf",
  "NotoSansKR-Regular.ttf",
  "DroidSansFallbackFull.ttf",
] as const;

const FONT_TRACE_PATHS = POSTER_AND_CAPTION_FONT_FILES.map((file) => `./assets/fonts/${file}`);

const PERSON_MODEL_PATHS = [
  "./assets/models/ssdlite-mobilenet-v2/model.json",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard1of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard2of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard3of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard4of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard5of5",
] as const;

const POSTER_TRACE_PATHS = [...FONT_TRACE_PATHS, ...PERSON_MODEL_PATHS];

export const FONT_TRACE_INCLUDES = {
  "/api/generate": POSTER_TRACE_PATHS,
  "/api/generated-images/[id]/poster": POSTER_TRACE_PATHS,
} as const;
