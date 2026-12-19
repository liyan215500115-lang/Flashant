/**
 * Files read from assets/fonts at request time.
 * Next's output tracing does not follow these readFileSync paths, so each
 * route that loads them must list the same files here.
 *
 * Poster faces match src/lib/poster/fonts.ts. Chinese poster type uses the
 * Source Han Serif CN subset. Spec captions match src/lib/spec-caption.ts.
 */
const POSTER_AND_CAPTION_FONT_FILES = [
  "source-han-serif/SourceHanSerifCN-Bold.otf",
  "source-han-serif/SourceHanSerifCN-Regular.otf",
  "NotoSans-Bold.ttf",
  "NotoSans-Regular.ttf",
  "NotoSansJP-Bold.ttf",
  "NotoSansJP-Regular.ttf",
  "NotoSansKR-Bold.ttf",
  "NotoSansKR-Regular.ttf",
  "DroidSansFallbackFull.ttf",
  "NotoNaskhArabic-Bold.ttf",
  "NotoNaskhArabic-Regular.ttf",
] as const;

const FONT_TRACE_PATHS = POSTER_AND_CAPTION_FONT_FILES.map((file) => `./assets/fonts/${file}`);

/**
 * Selling-point plates load these in addition to the poster faces.
 * faces() reads every file up front, so a missing Arabic face fails every language.
 */
const SELLING_POINT_FONT_FILES = [
  "NotoNaskhArabic-Bold.ttf",
  "NotoNaskhArabic-Regular.ttf",
] as const;

const PERSON_MODEL_PATHS = [
  "./assets/models/ssdlite-mobilenet-v2/model.json",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard1of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard2of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard3of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard4of5",
  "./assets/models/ssdlite-mobilenet-v2/group1-shard5of5",
] as const;

const POSTER_TRACE_PATHS = [...FONT_TRACE_PATHS, ...PERSON_MODEL_PATHS];
const GENERATE_TRACE_PATHS = [
  ...POSTER_TRACE_PATHS,
  ...SELLING_POINT_FONT_FILES.map((file) => `./assets/fonts/${file}`),
];

export const FONT_TRACE_INCLUDES = {
  "/api/generate": GENERATE_TRACE_PATHS,
  "/api/generated-images/[id]/poster": POSTER_TRACE_PATHS,
} as const;
