/**
 * Quiet-zone search for in-scene type.
 * Mask, gradient, and window sums run on a downsampled raster through integral
 * images, so cost stays bounded as the source frame grows.
 * Edge density, product fraction, and luma spread are configuration, not
 * constants buried in the loop.
 */

export interface QuietWindowSpec {
  /** Fraction of the frame width. */
  w: number;
  /** Fraction of the frame height. */
  h: number;
}

export interface QuietZoneConfig {
  /** Foreground when the RGB distance from the border median exceeds this. */
  productDist: number;
  /** Dilation radius as a fraction of the short side. */
  dilateFrac: number;
  productFracMax: number;
  /** Mean gradient magnitude, measured on the analysis raster. */
  edgeMeanMax: number;
  lumStdMax: number;
  /** Product fraction allowed inside the expanded glyph box. */
  collisionFracMax: number;
  minWidthFracOfS: number;
  minWidthFracOfW: number;
  minHeightFrac: number;
  marginAt1200: number;
  marginFracOfS: number;
  analysisMaxSide: number;
  windowStepDivisor: number;
  maxCandidates: number;
  scoreProd: number;
  scoreEdge: number;
  scoreStd: number;
  /** Channel-mean gray at or above this selects dark ink. */
  lumInkSplit: number;
  windows: readonly QuietWindowSpec[];
}

export const QUIET_ZONE_CONFIG: QuietZoneConfig = {
  productDist: 38,
  dilateFrac: 0.018,
  productFracMax: 0.08,
  edgeMeanMax: 12,
  lumStdMax: 38,
  collisionFracMax: 0.02,
  minWidthFracOfS: 0.42,
  minWidthFracOfW: 0.45,
  minHeightFrac: 0.12,
  marginAt1200: 48,
  marginFracOfS: 0.045,
  analysisMaxSide: 256,
  windowStepDivisor: 36,
  maxCandidates: 12,
  scoreProd: 2.2,
  scoreEdge: 0.035,
  scoreStd: 0.012,
  lumInkSplit: 110,
  windows: [
    { w: 0.55, h: 0.22 },
    { w: 0.5, h: 0.2 },
    { w: 0.48, h: 0.18 },
    { w: 0.42, h: 0.16 },
    { w: 0.6, h: 0.24 },
  ],
};

export function resolveQuietZoneConfig(overrides?: Partial<QuietZoneConfig>): QuietZoneConfig {
  return { ...QUIET_ZONE_CONFIG, ...overrides };
}

export interface QuietRect {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  productFrac: number;
  edgeMean: number;
  lumStd: number;
  lumMedian: number;
}

export interface QuietSearch {
  rects: QuietRect[];
  productFill: number;
  analysis: { width: number; height: number };
}

export interface PixelSource {
  data: Buffer;
  width: number;
  height: number;
  channels: number;
}

interface Analysis {
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  product: Float64Array;
  edge: Float64Array;
  lum: Float32Array;
  lumSq: Float64Array;
  productFill: number;
}

function integral(values: ArrayLike<number>, width: number, height: number): Float64Array {
  const out = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += values[y * width + x];
      out[(y + 1) * stride + (x + 1)] = out[y * stride + (x + 1)] + row;
    }
  }
  return out;
}

function rectSum(table: Float64Array, width: number, x0: number, y0: number, x1: number, y1: number): number {
  const stride = width + 1;
  return table[y1 * stride + x1] - table[y0 * stride + x1] - table[y1 * stride + x0] + table[y0 * stride + x0];
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Square dilation via a separable run-length max. Radius is in analysis pixels. */
function dilate(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return mask;
  const horizontal = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    let run = 0;
    for (let x = 0; x < width + radius; x += 1) {
      if (x < width && mask[y * width + x]) run += 1;
      const leave = x - (radius * 2 + 1);
      if (leave >= 0 && mask[y * width + leave]) run -= 1;
      const dest = x - radius;
      if (dest >= 0 && dest < width && run > 0) horizontal[y * width + dest] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x += 1) {
    let run = 0;
    for (let y = 0; y < height + radius; y += 1) {
      if (y < height && horizontal[y * width + x]) run += 1;
      const leave = y - (radius * 2 + 1);
      if (leave >= 0 && horizontal[leave * width + x]) run -= 1;
      const dest = y - radius;
      if (dest >= 0 && dest < height && run > 0) out[dest * width + x] = 1;
    }
  }
  return out;
}

function buildAnalysis(source: PixelSource, config: QuietZoneConfig): Analysis {
  const { data, width, height, channels } = source;
  const longSide = Math.max(width, height);
  const scale = longSide > config.analysisMaxSide ? config.analysisMaxSide / longSide : 1;
  const dw = Math.max(1, Math.round(width * scale));
  const dh = Math.max(1, Math.round(height * scale));
  const rgb = new Uint8Array(dw * dh * 3);
  const lum = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const y0 = Math.floor((y * height) / dh);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / dh));
    for (let x = 0; x < dw; x += 1) {
      const x0 = Math.floor((x * width) / dw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / dw));
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const i = (sy * width + sx) * channels;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count += 1;
        }
      }
      const inv = count > 0 ? 1 / count : 0;
      const rr = r * inv;
      const gg = g * inv;
      const bb = b * inv;
      const o = (y * dw + x) * 3;
      rgb[o] = rr;
      rgb[o + 1] = gg;
      rgb[o + 2] = bb;
      lum[y * dw + x] = (rr + gg + bb) / 3;
    }
  }

  const border: number[][] = [[], [], []];
  const push = (x: number, y: number) => {
    const o = (y * dw + x) * 3;
    border[0].push(rgb[o]);
    border[1].push(rgb[o + 1]);
    border[2].push(rgb[o + 2]);
  };
  for (let x = 0; x < dw; x += 1) {
    push(x, 0);
    if (dh > 1) push(x, dh - 1);
  }
  for (let y = 1; y < dh - 1; y += 1) {
    push(0, y);
    if (dw > 1) push(dw - 1, y);
  }
  const bg = [median(border[0]), median(border[1]), median(border[2])];
  const mask = new Uint8Array(dw * dh);
  for (let i = 0; i < dw * dh; i += 1) {
    const o = i * 3;
    const dr = rgb[o] - bg[0];
    const dg = rgb[o + 1] - bg[1];
    const db = rgb[o + 2] - bg[2];
    if (Math.hypot(dr, dg, db) > config.productDist) mask[i] = 1;
  }
  const radius = Math.max(0, Math.round(config.dilateFrac * Math.min(dw, dh)));
  const productMask = dilate(mask, dw, dh, radius);
  const product = new Float64Array(dw * dh);
  let productSum = 0;
  for (let i = 0; i < productMask.length; i += 1) {
    product[i] = productMask[i];
    productSum += productMask[i];
  }

  const edge = new Float64Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const left = lum[y * dw + Math.max(0, x - 1)];
      const right = lum[y * dw + Math.min(dw - 1, x + 1)];
      const up = lum[Math.max(0, y - 1) * dw + x];
      const down = lum[Math.min(dh - 1, y + 1) * dw + x];
      const gx = x === 0 || x === dw - 1 ? right - left : (right - left) / 2;
      const gy = y === 0 || y === dh - 1 ? down - up : (down - up) / 2;
      edge[y * dw + x] = Math.hypot(gx, gy);
    }
  }
  const lumSq = new Float64Array(dw * dh);
  for (let i = 0; i < lum.length; i += 1) lumSq[i] = lum[i] * lum[i];
  return {
    width: dw,
    height: dh,
    scaleX: width / dw,
    scaleY: height / dh,
    product,
    edge,
    lum,
    lumSq,
    productFill: productMask.length ? productSum / productMask.length : 0,
  };
}

function windowMedian(lum: Float32Array, width: number, x: number, y: number, w: number, h: number): number {
  const samples: number[] = [];
  const sx = Math.max(1, Math.floor(w / 12));
  const sy = Math.max(1, Math.floor(h / 12));
  for (let yy = y; yy < y + h; yy += sy) {
    for (let xx = x; xx < x + w; xx += sx) samples.push(lum[yy * width + xx]);
  }
  return median(samples);
}

export interface QuietField {
  search: QuietSearch;
  fractionIn(box: { left: number; top: number; right: number; bottom: number }): number;
}

export function prepareQuietField(source: PixelSource, config: QuietZoneConfig = QUIET_ZONE_CONFIG): QuietField {
  const analysis = buildAnalysis(source, config);
  const productII = integral(analysis.product, analysis.width, analysis.height);
  return {
    search: searchWindows(source, analysis, productII, config),
    fractionIn(box) {
      const x0 = Math.max(0, Math.min(analysis.width, Math.floor(box.left / analysis.scaleX)));
      const y0 = Math.max(0, Math.min(analysis.height, Math.floor(box.top / analysis.scaleY)));
      const x1 = Math.max(x0, Math.min(analysis.width, Math.ceil(box.right / analysis.scaleX)));
      const y1 = Math.max(y0, Math.min(analysis.height, Math.ceil(box.bottom / analysis.scaleY)));
      if (x1 <= x0 || y1 <= y0) return 1;
      return rectSum(productII, analysis.width, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
    },
  };
}

export function findQuietRects(source: PixelSource, config: QuietZoneConfig = QUIET_ZONE_CONFIG): QuietSearch {
  return prepareQuietField(source, config).search;
}

function searchWindows(
  source: PixelSource,
  analysis: Analysis,
  productII: Float64Array,
  config: QuietZoneConfig,
): QuietSearch {
  const { width: dw, height: dh } = analysis;
  const fullW = source.width;
  const fullH = source.height;
  const short = Math.min(fullW, fullH);
  const marginFull = Math.max(
    Math.max(1, Math.round((config.marginAt1200 * short) / 1200)),
    config.marginFracOfS * short,
  );
  const marginX = Math.max(1, Math.round(marginFull / analysis.scaleX));
  const marginY = Math.max(1, Math.round(marginFull / analysis.scaleY));
  const achievable = [config.minWidthFracOfS * short, config.minWidthFracOfW * fullW]
    .filter((need) => need <= fullW - 2 * marginFull);
  const minWidthFull = achievable.length ? Math.min(...achievable) : Number.POSITIVE_INFINITY;
  const minHeightFull = config.minHeightFrac * fullH;
  const stepFull = Math.max(8, Math.floor(short / config.windowStepDivisor));
  const stepX = Math.max(1, Math.round(stepFull / analysis.scaleX));
  const stepY = Math.max(1, Math.round(stepFull / analysis.scaleY));
  const edgeII = integral(analysis.edge, dw, dh);
  const lumII = integral(analysis.lum, dw, dh);
  const lumSqII = integral(analysis.lumSq, dw, dh);
  let upperProduct = 0;
  let lowerProduct = 0;
  const mid = Math.floor(dh / 2);
  for (let i = 0; i < analysis.product.length; i += 1) {
    if (Math.floor(i / dw) < mid) upperProduct += analysis.product[i];
    else lowerProduct += analysis.product[i];
  }
  const productInUpper = upperProduct >= lowerProduct;
  const found: QuietRect[] = [];
  for (const spec of config.windows) {
    const ww = Math.min(
      dw - 2 * marginX,
      Math.max(Math.round((fullW * spec.w) / analysis.scaleX), Math.round(minWidthFull / analysis.scaleX)),
    );
    const hh = Math.min(
      dh - 2 * marginY,
      Math.max(Math.round((fullH * spec.h) / analysis.scaleY), Math.round(minHeightFull / analysis.scaleY)),
    );
    if (ww < Math.round(minWidthFull / analysis.scaleX) || hh < Math.round(minHeightFull / analysis.scaleY)) continue;
    if (ww <= 0 || hh <= 0 || marginX + ww > dw || marginY + hh > dh) continue;
    for (let y = marginY; y <= dh - hh - marginY; y += stepY) {
      for (let x = marginX; x <= dw - ww - marginX; x += stepX) {
        const area = ww * hh;
        const prod = rectSum(productII, dw, x, y, x + ww, y + hh) / area;
        if (prod > config.productFracMax) continue;
        const edgeMean = rectSum(edgeII, dw, x, y, x + ww, y + hh) / area;
        if (edgeMean > config.edgeMeanMax) continue;
        const mean = rectSum(lumII, dw, x, y, x + ww, y + hh) / area;
        const meanSq = rectSum(lumSqII, dw, x, y, x + ww, y + hh) / area;
        const lumStd = Math.sqrt(Math.max(0, meanSq - mean * mean));
        if (lumStd > config.lumStdMax) continue;
        const fullX = Math.round(x * analysis.scaleX);
        const fullY = Math.round(y * analysis.scaleY);
        const fullRectW = Math.max(1, Math.round(ww * analysis.scaleX));
        const fullRectH = Math.max(1, Math.round(hh * analysis.scaleY));
        const cy = fullY + fullRectH / 2;
        let zone = 0;
        if (cy <= fullH * 0.34) zone += 0.3;
        else if (cy <= fullH * 0.5) zone += 0.12;
        else if (cy >= fullH * 0.68 && productInUpper) zone += 0.06;
        if (fullX <= fullW * 0.18) zone += 0.1;
        found.push({
          x: fullX,
          y: fullY,
          w: fullRectW,
          h: fullRectH,
          score: zone - config.scoreProd * prod - config.scoreEdge * edgeMean - config.scoreStd * lumStd,
          productFrac: prod,
          edgeMean,
          lumStd,
          lumMedian: windowMedian(analysis.lum, dw, x, y, ww, hh),
        });
      }
    }
  }
  found.sort((a, b) => b.score - a.score);
  const kept: QuietRect[] = [];
  for (const rect of found) {
    if (kept.some((other) => Math.abs(rect.x - other.x) < stepFull * 2 && Math.abs(rect.y - other.y) < stepFull * 2)) continue;
    kept.push(rect);
    if (kept.length >= config.maxCandidates) break;
  }
  return {
    rects: kept,
    productFill: analysis.productFill,
    analysis: { width: dw, height: dh },
  };
}
