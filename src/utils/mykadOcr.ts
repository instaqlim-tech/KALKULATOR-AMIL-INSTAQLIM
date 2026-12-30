import Tesseract, { OEM, PSM } from 'tesseract.js';

export interface ParsedMyKad {
  ic: string;
  name: string;
  address: string;
  rawText: string;
  confidence?: number;
  passesUsed?: number;
}

export interface MyKadOcrOptions {
  /** Set true when the input image is already tightly cropped to the MyKad frame (e.g. camera guide capture). */
  isCardCropped?: boolean;
  /** Optional clockwise rotation in degrees (0, 90, 180, 270) applied before OCR. */
  rotationDeg?: 0 | 90 | 180 | 270;
}

interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PreprocessOptions {
  targetWidth?: number;
  crop?: NormalizedRect;
  rotationDeg?: 0 | 90 | 180 | 270;
  mode: 'enhanced-gray' | 'adaptive-binary';
  adaptiveOffset?: number;
}

const MALAYSIAN_STATES = [
  'WILAYAH PERSEKUTUAN KUALA LUMPUR',
  'WILAYAH PERSEKUTUAN PUTRAJAYA',
  'WILAYAH PERSEKUTUAN LABUAN',
  'W.P. KUALA LUMPUR',
  'WP KUALA LUMPUR',
  'W.P. PUTRAJAYA',
  'WP PUTRAJAYA',
  'W.P. LABUAN',
  'WP LABUAN',
  'WILAYAH PERSEKUTUAN',
  'NEGERI SEMBILAN',
  'PULAU PINANG',
  'KUALA LUMPUR',
  'TERENGGANU',
  'PUTRAJAYA',
  'SELANGOR',
  'KELANTAN',
  'SARAWAK',
  'PAHANG',
  'MELAKA',
  'LABUAN',
  'PENANG',
  'PERLIS',
  'JOHOR',
  'KEDAH',
  'PERAK',
  'SABAH',
];

const HEADER_OR_METADATA_STOPWORDS = [
  'KAD PENGENALAN',
  'IDENTITY CARD',
  'WARGANEGARA',
  'PEREMPUAN',
  'MALAYSIA',
  'ISLAMIC',
  'LELAKI',
  'MYKAD',
  'ISLAM',
  'CARD',
  'CITIZEN',
  'JPN',
];

const ADDRESS_START_REGEX =
  /^(NO\.?\s*\d|LOT\s+\d|PT\s*\d|P\.?T\.?\s*\d|BLOK\s|BLOCK\s|UNIT\s|TINGKAT\s|TKT\s|ARAS\s|JALAN\s|JLN\.?\s|LORONG\s|LRG\.?\s|TAMAN\s|TMN\.?\s|KAMPUNG\s|KG\.?\s|FELDA\s|FELCRA\s|PERSIARAN\s|LEBUH\s|LINGKARAN\s|LENGKOK\s|SOLOK\s|MEDAN\s|BANDAR\s|BDR\.?\s|DESA\s|FLAT\s|PPR\s|APARTMENT\s|APARTMEN\s|KONDO|RUMAH\s|KUARTERS\s|BATU\s+\d|BT\.?\s*\d|KM\s*\d|PETI\s+SURAT|P\.?O\.?\s*BOX|SIMPANG\s|PARIT\s|BUKIT\s|SUNGAI\s|SG\.?\s|SEKSYEN\s|PRESINT\s|ZON\s|FASA\s|\d+[A-Z]?\s*,|\d+[A-Z]?\s+[A-Z])/i;

const ADDRESS_KEYWORD_REGEX =
  /\b(JALAN|JLN|LORONG|LRG|TAMAN|TMN|KAMPUNG|KG|FELDA|FELCRA|PERSIARAN|BANDAR|BDR|BLOK|BLOCK|UNIT|LOT|NO|PT|TINGKAT|ARAS|FLAT|PPR|APARTMENT|APARTMEN|KONDOMINIUM|DESA|BUKIT|SUNGAI|SG|PARIT|SIMPANG|BATU|SEKSYEN|PRESINT|FASA|KOTA|TINGGI|TIMUR|BARAT|UTARA|SELATAN|JAYA|INDAH|UTAMA|PERDANA|MAJU|DAMAI|HARMONI|PUTRA|SERI|SRI|SENTOSA|SEJAHTERA|MAS|BARU|LAMA)\b/i;

const NAME_CONNECTOR_REGEX =
  /\b(BIN|BINTI|BTE|B\.|BT\.?|A\/L|A\/P|ANAK|AK\.?|S\/O|D\/O)\b/i;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal membaca imej MyKad untuk OCR.'));
    img.src = src;
  });
}

/**
 * Draw image onto a canvas with optional clockwise rotation and normalized ROI crop,
 * then apply either red-weighted contrast-stretched sharpening or local adaptive binarization.
 */
async function renderPreprocessedCanvas(
  imageDataUrl: string,
  options: PreprocessOptions
): Promise<HTMLCanvasElement> {
  const img = await loadImage(imageDataUrl);
  const rotation = options.rotationDeg ?? 0;

  // Step 1: Rotate source image if requested
  const baseCanvas = document.createElement('canvas');
  const swapDims = rotation === 90 || rotation === 270;
  baseCanvas.width = swapDims ? img.height : img.width;
  baseCanvas.height = swapDims ? img.width : img.height;
  const baseCtx = baseCanvas.getContext('2d');
  if (!baseCtx) {
    throw new Error('Kanvas pelayar tidak tersedia untuk pemprosesan imej.');
  }

  baseCtx.save();
  if (rotation === 90) {
    baseCtx.translate(baseCanvas.width, 0);
    baseCtx.rotate(Math.PI / 2);
  } else if (rotation === 180) {
    baseCtx.translate(baseCanvas.width, baseCanvas.height);
    baseCtx.rotate(Math.PI);
  } else if (rotation === 270) {
    baseCtx.translate(0, baseCanvas.height);
    baseCtx.rotate((3 * Math.PI) / 2);
  }
  baseCtx.drawImage(img, 0, 0);
  baseCtx.restore();

  // Step 2: Crop to ROI if provided
  const crop = options.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.max(0, Math.round(crop.x * baseCanvas.width));
  const sy = Math.max(0, Math.round(crop.y * baseCanvas.height));
  const sw = Math.max(1, Math.min(baseCanvas.width - sx, Math.round(crop.w * baseCanvas.width)));
  const sh = Math.max(1, Math.min(baseCanvas.height - sy, Math.round(crop.h * baseCanvas.height)));

  // Step 3: Scale to optimal OCR width (upscale small captures, cap very large photos)
  const targetW = options.targetWidth ?? 1600;
  const minW = 900;
  let outW = sw;
  let outH = sh;
  if (sw > targetW) {
    outH = Math.round((sh * targetW) / sw);
    outW = targetW;
  } else if (sw < minW) {
    const scale = Math.min(2.2, minW / sw);
    outW = Math.round(sw * scale);
    outH = Math.round(sh * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return baseCanvas;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(baseCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

  const imageData = ctx.getImageData(0, 0, outW, outH);
  const data = imageData.data;
  const pixelCount = outW * outH;
  const gray = new Uint8Array(pixelCount);

  // Red-weighted luminance suppresses Malaysian MyKad's blue/cyan background wave
  // while keeping dark black printed ink strongly separated.
  const hist = new Uint32Array(256);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = Math.min(255, Math.max(0, Math.round(0.68 * r + 0.24 * g + 0.08 * b)));
    gray[p] = lum;
    hist[lum]++;
  }

  // Percentile linear contrast stretch (2% - 98%) to normalize dim or overexposed captures
  const lowTarget = Math.floor(pixelCount * 0.02);
  const highTarget = Math.floor(pixelCount * 0.98);
  let cumulative = 0;
  let pLow = 0;
  let pHigh = 255;
  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= lowTarget) {
      pLow = v;
      break;
    }
  }
  cumulative = 0;
  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= highTarget) {
      pHigh = v;
      break;
    }
  }

  const range = Math.max(24, pHigh - pLow);
  const stretched = new Uint8Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    const norm = ((gray[p] - pLow) * 255) / range;
    stretched[p] = Math.max(0, Math.min(255, Math.round(norm)));
  }

  if (options.mode === 'enhanced-gray') {
    // Subtle 3x3 unsharp mask to crisp up MyKad characters without amplifying noise
    const sharpened = new Uint8Array(pixelCount);
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const idx = y * outW + x;
        if (x === 0 || y === 0 || x === outW - 1 || y === outH - 1) {
          sharpened[idx] = stretched[idx];
          continue;
        }
        const center = stretched[idx];
        const blur =
          (stretched[idx - outW - 1] +
            stretched[idx - outW] +
            stretched[idx - outW + 1] +
            stretched[idx - 1] +
            center +
            stretched[idx + 1] +
            stretched[idx + outW - 1] +
            stretched[idx + outW] +
            stretched[idx + outW + 1]) /
          9;
        const val = center + (center - blur) * 0.85;
        sharpened[idx] = Math.max(0, Math.min(255, Math.round(val)));
      }
    }

    for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
      const v = sharpened[p];
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  } else {
    // Fast O(W*H) integral-image adaptive mean thresholding (Bradley-Roth method)
    // Handles uneven lighting, shadows, and MyKad hologram glare much better than global threshold.
    const integral = new Float64Array((outW + 1) * (outH + 1));
    const stride = outW + 1;
    for (let y = 0; y < outH; y++) {
      let rowSum = 0;
      const rowOffset = (y + 1) * stride;
      const prevRowOffset = y * stride;
      const srcOffset = y * outW;
      for (let x = 0; x < outW; x++) {
        rowSum += stretched[srcOffset + x];
        integral[rowOffset + x + 1] = integral[prevRowOffset + x + 1] + rowSum;
      }
    }

    const halfWin = Math.max(12, Math.round(outW / 44));
    const offset = options.adaptiveOffset ?? 14;

    for (let y = 0; y < outH; y++) {
      const y1 = Math.max(0, y - halfWin);
      const y2 = Math.min(outH - 1, y + halfWin);
      const r1 = y1 * stride;
      const r2 = (y2 + 1) * stride;
      for (let x = 0; x < outW; x++) {
        const x1 = Math.max(0, x - halfWin);
        const x2 = Math.min(outW - 1, x + halfWin);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[r2 + x2 + 1] -
          integral[r1 + x2 + 1] -
          integral[r2 + x1] +
          integral[r1 + x1];
        const localMean = sum / area;
        const p = y * outW + x;
        const bin = stretched[p] < localMean - offset ? 0 : 255;
        const i = p * 4;
        data[i] = bin;
        data[i + 1] = bin;
        data[i + 2] = bin;
        data[i + 3] = 255;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

export async function preprocessImageForOcr(imageDataUrl: string): Promise<string> {
  const canvas = await renderPreprocessedCanvas(imageDataUrl, {
    mode: 'enhanced-gray',
    targetWidth: 1600,
  });
  return canvas.toDataURL('image/png');
}

function fixOcrDigits(raw: string): string {
  return raw
    .replace(/[OoQD]/g, '0')
    .replace(/[Iil|!\]]/g, '1')
    .replace(/[Zz]/g, '2')
    .replace(/[Ss]/g, '5')
    .replace(/G/g, '6')
    .replace(/T/g, '7')
    .replace(/B/g, '8')
    .replace(/\D/g, '');
}

function isValidMalaysianIc(digits: string): boolean {
  if (!/^\d{12}$/.test(digits)) return false;
  const month = parseInt(digits.slice(2, 4), 10);
  const day = parseInt(digits.slice(4, 6), 10);
  const pb = parseInt(digits.slice(6, 8), 10);
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  if (pb === 0) return false;
  // February / 30-day month sanity
  if (month === 2 && day > 29) return false;
  if ([4, 6, 9, 11].includes(month) && day > 30) return false;
  return true;
}

function extractIcFromLines(lines: string[]): { ic: string; lineIndex: number } {
  // Pass A: Exact standard hyphen/space separated 12-digit NRIC with date validation
  const exactRegex = /\b(\d{6})[-\s._:]*(\d{2})[-\s._:]*(\d{4})\b/g;
  for (let i = 0; i < lines.length; i++) {
    let match: RegExpExecArray | null;
    exactRegex.lastIndex = 0;
    while ((match = exactRegex.exec(lines[i])) !== null) {
      const digits = `${match[1]}${match[2]}${match[3]}`;
      if (isValidMalaysianIc(digits)) {
        return { ic: digits, lineIndex: i };
      }
    }
  }

  // Pass B: Fuzzy OCR digit confusion recovery (e.g. O->0, I/l->1, S->5, B->8)
  // Restricted to IC-shaped sequences (6-2-4 or compact 12-char alphanumeric token)
  const fuzzySeparatedRegex =
    /(?:^|[^A-Za-z0-9])([0-9OoQDIil|!ZzSsGTB]{6})[-\s._:]+([0-9OoQDIil|!ZzSsGTB]{2})[-\s._:]+([0-9OoQDIil|!ZzSsGTB]{4})(?:$|[^A-Za-z0-9])/g;
  for (let i = 0; i < lines.length; i++) {
    let match: RegExpExecArray | null;
    fuzzySeparatedRegex.lastIndex = 0;
    while ((match = fuzzySeparatedRegex.exec(lines[i])) !== null) {
      const digits = fixOcrDigits(`${match[1]}${match[2]}${match[3]}`);
      if (isValidMalaysianIc(digits)) {
        return { ic: digits, lineIndex: i };
      }
    }
  }

  // Pass C: Compact 12-char fuzzy candidate on a line that looks numeric-heavy
  const fuzzyCompactRegex = /(?:^|[^A-Za-z0-9])([0-9OoQDIil|!ZzSsGTB]{12})(?:$|[^A-Za-z0-9])/g;
  for (let i = 0; i < lines.length; i++) {
    const rawDigitCount = (lines[i].match(/\d/g) || []).length;
    if (rawDigitCount < 7) continue; // Avoid turning pure words into digits
    let match: RegExpExecArray | null;
    fuzzyCompactRegex.lastIndex = 0;
    while ((match = fuzzyCompactRegex.exec(lines[i])) !== null) {
      const candidate = match[1];
      const digitCountInCand = (candidate.match(/\d/g) || []).length;
      if (digitCountInCand < 8) continue;
      const digits = fixOcrDigits(candidate);
      if (isValidMalaysianIc(digits)) {
        return { ic: digits, lineIndex: i };
      }
    }
  }

  return { ic: '', lineIndex: -1 };
}

function isHeaderOrMetadataLine(line: string): boolean {
  const upper = line.toUpperCase();
  return HEADER_OR_METADATA_STOPWORDS.some((w) =>
    new RegExp(`\\b${w.replace(/\s+/g, '\\s+')}\\b`).test(upper)
  );
}

function cleanNameSegment(line: string): string {
  let cleaned = line
    .toUpperCase()
    // Fix common OCR typos in Malaysian name connectors
    .replace(/\bB1NT1\b|\bBINT1\b|\bB1NTI\b|\bBINTT\b/g, 'BINTI')
    .replace(/\bB1N\b|\b8IN\b/g, 'BIN')
    .replace(/\bA\s*\/\s*1\b|\bA\s*\/\s*I\b/g, 'A/L')
    .replace(/\bA\s*\/\s*F\b/g, 'A/P')
    .replace(/[^A-Z\s'@./-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stray leading/trailing single non-meaningful punctuation or hologram chars
  cleaned = cleaned.replace(/^[-./']+|[-./']+$/g, '').trim();
  // Remove isolated trailing single-letter noise (except valid initial like "B" or "A")
  const tokens = cleaned.split(' ').filter(Boolean);
  while (tokens.length > 1 && tokens[0].length === 1 && !/^[A-Z]$/.test(tokens[0])) {
    tokens.shift();
  }
  return tokens.join(' ').trim();
}

function isPlausibleNameLine(line: string): boolean {
  const upper = line.toUpperCase().trim();
  if (upper.length < 3) return false;
  if (isHeaderOrMetadataLine(upper)) return false;
  if (ADDRESS_START_REGEX.test(upper)) return false;
  // State-only lines are address lines, not names
  if (MALAYSIAN_STATES.some((st) => upper === st || upper.endsWith(` ${st}`))) {
    return false;
  }
  // Postcode present => address
  if (/\b\d{5}\b/.test(upper)) return false;
  // Real Malaysian names don't have multiple digits (allow at most 1 OCR typo digit like B1N)
  const digits = (upper.match(/\d/g) || []).length;
  if (digits > 1) return false;

  const cleaned = cleanNameSegment(upper);
  const letters = (cleaned.match(/[A-Z]/g) || []).length;
  if (letters < 3) return false;
  // High alphabetic ratio avoids hologram garbage
  if (letters / Math.max(1, upper.replace(/\s/g, '').length) < 0.65) return false;

  // Reject lines that are predominantly address keywords (unless containing BIN/BINTI/etc.)
  if (!NAME_CONNECTOR_REGEX.test(cleaned) && ADDRESS_KEYWORD_REGEX.test(cleaned)) {
    // Watch out: "KOTA", "JAYA", "PUTRA", "SERI", "INDAH", "MAS" can appear in names too,
    // so only reject strong street/location prefixes here.
    if (/^(JALAN|JLN|TAMAN|TMN|KAMPUNG|KG|FELDA|FELCRA|LORONG|LRG|PERSIARAN|BLOK|LOT|NO\b)/i.test(cleaned)) {
      return false;
    }
  }

  return true;
}

function normalizePostcodeToken(line: string): string {
  // Fix 5-char postcode with 1 OCR typo letter at start of town line (e.g. "819O0 KOTA TINGGI")
  return line.replace(/(^|\s)([0-9OoQDIilSsB]{5})(\s+[A-Za-z])/g, (full, pre, tok, post) => {
    const rawDigits = (tok.match(/\d/g) || []).length;
    if (rawDigits >= 3) {
      const fixed = fixOcrDigits(tok);
      if (fixed.length === 5) {
        return `${pre}${fixed}${post}`;
      }
    }
    return full;
  });
}

function cleanAddressLine(line: string): string {
  let cleaned = normalizePostcodeToken(line).toUpperCase();
  for (const sw of HEADER_OR_METADATA_STOPWORDS) {
    cleaned = cleaned.replace(new RegExp(`\\b${sw.replace(/\s+/g, '\\s+')}\\b`, 'gi'), '');
  }
  cleaned = cleaned
    .replace(/[^A-Z0-9\s,.\-/&]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[,\s.-]+|[,\s.-]+$/g, '')
    .trim();
  return cleaned;
}

function hasMalaysianState(upperLine: string): boolean {
  return MALAYSIAN_STATES.some((st) =>
    new RegExp(`(^|\\s|,)${st.replace(/\./g, '\\.')}(\\s|,|$)`).test(upperLine)
  );
}

export function parseMyKadText(text: string): ParsedMyKad {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 1);

  // 1. Extract 12-digit Malaysian NRIC + line index anchor
  const { ic, lineIndex: icLineIndex } = extractIcFromLines(rawLines);

  // 2. Extract Full Name (supporting 1-2+ wrapped lines & non-BIN/BINTI names)
  let name = '';
  let nameEndIndex = -1;

  // Strategy A: Positional anchor right below the IC line (most reliable on MyKad)
  if (icLineIndex !== -1) {
    const nameLines: string[] = [];
    let scanIdx = icLineIndex + 1;
    let skipped = 0;

    while (scanIdx < rawLines.length && nameLines.length < 3) {
      const candidate = rawLines[scanIdx];
      if (isHeaderOrMetadataLine(candidate)) {
        if (nameLines.length > 0) break;
        scanIdx++;
        continue;
      }

      if (isPlausibleNameLine(candidate)) {
        const cleaned = cleanNameSegment(candidate);
        if (cleaned.length >= 3) {
          nameLines.push(cleaned);
          nameEndIndex = scanIdx;
          // If this line already contains BIN/BINTI/A/L/A/P and has a father's name after it,
          // usually the name finishes on this line unless next line is a short uppercase continuation.
          scanIdx++;
          continue;
        }
      }

      if (nameLines.length > 0) {
        // Address or non-name line encountered -> stop collecting name lines
        break;
      }

      // Allow skipping at most 1 noisy hologram line right under the IC
      skipped++;
      if (skipped > 1) break;
      scanIdx++;
    }

    if (nameLines.length > 0) {
      name = nameLines.join(' ').replace(/\s+/g, ' ').trim();
    }
  }

  // Strategy B: Connector keyword fallback (BIN / BINTI / A/L / A/P / ANAK) with wrap-line merging
  if (!name) {
    for (let i = 0; i < rawLines.length; i++) {
      const cleaned = cleanNameSegment(rawLines[i]);
      if (NAME_CONNECTOR_REGEX.test(cleaned) && isPlausibleNameLine(rawLines[i])) {
        const parts: string[] = [];

        // If line starts with BIN/BINTI/etc., merge the preceding plausible name line
        if (/^(BIN|BINTI|BTE|B\.|BT\.?|A\/L|A\/P|ANAK|S\/O|D\/O)\b/i.test(cleaned) && i > 0) {
          if (isPlausibleNameLine(rawLines[i - 1])) {
            parts.push(cleanNameSegment(rawLines[i - 1]));
          }
        } else if (
          i > 0 &&
          isPlausibleNameLine(rawLines[i - 1]) &&
          !NAME_CONNECTOR_REGEX.test(cleanNameSegment(rawLines[i - 1])) &&
          (icLineIndex === -1 || i - 1 > icLineIndex)
        ) {
          // Often line 1 is first name ("MUHAMMAD AMIRUL") and line 2 is ("HAKIM BIN ABDULLAH")
          const prevClean = cleanNameSegment(rawLines[i - 1]);
          if (prevClean.split(' ').length >= 1 && prevClean.length >= 4) {
            parts.push(prevClean);
          }
        }

        parts.push(cleaned);
        nameEndIndex = i;

        // If line ends with BIN/BINTI/etc., merge the following plausible name line
        if (/\b(BIN|BINTI|BTE|B\.|BT\.?|A\/L|A\/P|ANAK|S\/O|D\/O)$/i.test(cleaned) && i + 1 < rawLines.length) {
          if (isPlausibleNameLine(rawLines[i + 1])) {
            parts.push(cleanNameSegment(rawLines[i + 1]));
            nameEndIndex = i + 1;
          }
        }

        name = parts.join(' ').replace(/\s+/g, ' ').trim();
        break;
      }
    }
  }

  // 3. Extract Address lines strictly below Name (or below IC) up to Postcode + State
  const addressParts: string[] = [];
  const startIdx = nameEndIndex !== -1 ? nameEndIndex + 1 : icLineIndex !== -1 ? icLineIndex + 1 : 0;

  if (startIdx < rawLines.length) {
    let foundPostcode = false;
    for (let i = startIdx; i < rawLines.length; i++) {
      const line = rawLines[i];
      const cleaned = cleanAddressLine(line);
      if (cleaned.length < 3) continue;

      // Skip lines that are mostly symbols/hologram junk
      const alphaNumCount = (cleaned.match(/[A-Z0-9]/g) || []).length;
      if (alphaNumCount < 3 || alphaNumCount / cleaned.length < 0.55) continue;

      // Never duplicate the IC or Name inside the address
      if (ic && cleaned.replace(/\D/g, '').includes(ic)) continue;
      if (name && cleaned === name) continue;

      const hasPostcode = /\b\d{5}\b/.test(cleaned);
      const hasState = hasMalaysianState(cleaned);
      const hasAddressSignal =
        hasPostcode ||
        hasState ||
        ADDRESS_START_REGEX.test(cleaned) ||
        ADDRESS_KEYWORD_REGEX.test(cleaned) ||
        /\d/.test(cleaned);

      // If we are anchored right after the Name, accept clean middle street/area lines
      // (e.g. "SERI ALAM" or "BANDAR BARU") as well as lines with address signals.
      const isAnchoredContinuation = nameEndIndex !== -1 && addressParts.length < 5;

      if (hasAddressSignal || (isAnchoredContinuation && !isHeaderOrMetadataLine(line))) {
        if (!addressParts.includes(cleaned)) {
          addressParts.push(cleaned);
        }
        if (hasPostcode) foundPostcode = true;
        // Malaysian MyKad address always ends on the State line (e.g. JOHOR, SELANGOR)
        if (hasState && (foundPostcode || addressParts.length >= 2)) {
          break;
        }
        if (addressParts.length >= 5) break;
      }
    }
  }

  // Fallback address scan if anchoring missed completely
  if (addressParts.length === 0) {
    for (const line of rawLines) {
      const cleaned = cleanAddressLine(line);
      if (cleaned.length < 4) continue;
      if (ic && cleaned.replace(/\D/g, '').includes(ic)) continue;
      if (name && cleaned === name) continue;
      if (
        /\b\d{5}\b/.test(cleaned) ||
        hasMalaysianState(cleaned) ||
        ADDRESS_START_REGEX.test(cleaned) ||
        ADDRESS_KEYWORD_REGEX.test(cleaned)
      ) {
        if (!addressParts.includes(cleaned)) {
          addressParts.push(cleaned);
        }
        if (hasMalaysianState(cleaned) && addressParts.length >= 2) break;
      }
    }
  }

  return {
    ic,
    name,
    address: addressParts.join(', '),
    rawText: text,
  };
}

function scoreName(name: string): number {
  if (!name) return 0;
  let score = Math.min(name.length, 45);
  if (NAME_CONNECTOR_REGEX.test(name)) score += 25;
  const words = name.split(' ').filter((w) => w.length >= 2);
  if (words.length >= 2) score += 15;
  if (words.length >= 3) score += 10;
  return score;
}

function scoreAddress(address: string): number {
  if (!address) return 0;
  let score = Math.min(address.length, 60);
  if (/\b\d{5}\b/.test(address)) score += 30;
  if (hasMalaysianState(address.toUpperCase())) score += 25;
  if (ADDRESS_KEYWORD_REGEX.test(address)) score += 15;
  return score;
}

function mergeParsedResults(primary: ParsedMyKad, secondary: ParsedMyKad): ParsedMyKad {
  const bestIc = primary.ic || secondary.ic;
  const bestName =
    scoreName(secondary.name) > scoreName(primary.name) ? secondary.name : primary.name;
  const bestAddress =
    scoreAddress(secondary.address) > scoreAddress(primary.address)
      ? secondary.address
      : primary.address;

  const combinedRaw =
    secondary.rawText && secondary.rawText !== primary.rawText
      ? `${primary.rawText.trim()}\n\n--- Imbasan Lanjutan ---\n${secondary.rawText.trim()}`
      : primary.rawText;

  return {
    ic: bestIc,
    name: bestName,
    address: bestAddress,
    rawText: combinedRaw,
  };
}

export async function runMyKadOcr(
  imageDataUrl: string,
  onProgress?: (statusText: string) => void,
  options: MyKadOcrOptions = {}
): Promise<ParsedMyKad> {
  const { isCardCropped = false, rotationDeg = 0 } = options;

  onProgress?.('Menyediakan enjin imbasan MyKad...');
  const worker = await Tesseract.createWorker(
    'eng',
    OEM.LSTM_ONLY,
    {
      logger: (m) => {
        if (m.status === 'loading tesseract core' || m.status === 'loading language traineddata') {
          onProgress?.('Memuatkan model OCR...');
        } else if (m.status === 'recognizing text') {
          onProgress?.(`Membaca teks MyKad... ${Math.round(m.progress * 100)}%`);
        }
      },
    },
    {
      // Disable English dictionary bias so Malaysian names & addresses aren't auto-corrupted
      load_system_dawg: '0',
      load_freq_dawg: '0',
    }
  );

  try {
    let passesUsed = 1;

    // Pass 1: Red-weighted contrast-stretched & sharpened grayscale
    onProgress?.('Membersihkan latar & menajamkan teks (Tahap 1)...');
    const pass1Canvas = await renderPreprocessedCanvas(imageDataUrl, {
      mode: 'enhanced-gray',
      targetWidth: 1650,
      rotationDeg,
      // When tightly cropped to card, focus slightly away from the extreme right photo border
      crop: isCardCropped ? { x: 0.01, y: 0.04, w: 0.78, h: 0.92 } : undefined,
    });

    await worker.setParameters({
      tessedit_pageseg_mode: isCardCropped ? PSM.SINGLE_BLOCK : PSM.AUTO,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });

    const res1 = await worker.recognize(pass1Canvas);
    let merged = parseMyKadText(res1.data.text);
    let confidence = Math.round(res1.data.confidence || 0);

    // Check whether Pass 2 (adaptive binarization on text zone) is needed
    const needsPass2 =
      !merged.ic ||
      scoreName(merged.name) < 35 ||
      scoreAddress(merged.address) < 40;

    if (needsPass2) {
      passesUsed = 2;
      onProgress?.('Menjalankan imbasan terperinci anti-silau (Tahap 2)...');
      const pass2Canvas = await renderPreprocessedCanvas(imageDataUrl, {
        mode: 'adaptive-binary',
        targetWidth: 1700,
        rotationDeg,
        adaptiveOffset: 13,
        crop: isCardCropped ? { x: 0.01, y: 0.12, w: 0.74, h: 0.84 } : undefined,
      });

      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });

      const res2 = await worker.recognize(pass2Canvas);
      const parsed2 = parseMyKadText(res2.data.text);
      merged = mergeParsedResults(merged, parsed2);
      confidence = Math.max(confidence, Math.round(res2.data.confidence || 0));
    }

    // Pass 3 (fast targeted strip): If card is cropped and IC still missing, scan the IC strip directly
    if (!merged.ic && isCardCropped) {
      passesUsed = 3;
      onProgress?.('Menfokuskan bacaan zon No. Kad Pengenalan...');
      const icCanvas = await renderPreprocessedCanvas(imageDataUrl, {
        mode: 'adaptive-binary',
        targetWidth: 1200,
        rotationDeg,
        adaptiveOffset: 11,
        crop: { x: 0.02, y: 0.14, w: 0.65, h: 0.32 },
      });

      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        tessedit_char_whitelist: '0123456789- ',
        user_defined_dpi: '300',
      });

      const res3 = await worker.recognize(icCanvas);
      const parsed3 = parseMyKadText(res3.data.text);
      if (parsed3.ic) {
        merged.ic = parsed3.ic;
      }
    }

    return {
      ...merged,
      confidence,
      passesUsed,
    };
  } finally {
    await worker.terminate();
  }
}

export function compressProofImage(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        const maxW = 1920;
        if (w > maxW) {
          h = Math.round((h * maxW) / w);
          w = maxW;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const targetSize = 2 * 1024 * 1024;
        const processBlob = (quality: number) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                reject(new Error('Gagal memampatkan gambar.'));
                return;
              }
              if (blob.size <= targetSize || quality <= 0.15) {
                const compressed = new File(
                  [blob],
                  file.name.replace(/\.[^/.]+$/, '.jpg'),
                  { type: 'image/jpeg' }
                );
                resolve(compressed);
              } else {
                processBlob(quality - 0.1);
              }
            },
            'image/jpeg',
            quality
          );
        };
        processBlob(0.8);
      };
      img.onerror = () => reject(new Error('Gagal membaca imej.'));
      img.src = String(e.target?.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca fail.'));
    reader.readAsDataURL(file);
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(new Error('Gagal menukar fail kepada Base64.'));
  });
}
