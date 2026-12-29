import Tesseract from 'tesseract.js';

export interface ParsedMyKad {
  ic: string;
  name: string;
  address: string;
  rawText: string;
}

export function preprocessImageForOcr(imageDataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxW = 1000;
      let w = img.width;
      let h = img.height;
      if (w > maxW) {
        h = Math.round((h * maxW) / w);
        w = maxW;
      }

      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(imageDataUrl);
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;
      const factor = 1.5;

      for (let i = 0; i < data.length; i += 4) {
        let gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        gray = factor * (gray - 128) + 128;
        gray = Math.max(0, Math.min(255, gray));
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }

      ctx.putImageData(imageData, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => reject(new Error('Gagal memproses imej untuk OCR.'));
    img.src = imageDataUrl;
  });
}

export function parseMyKadText(text: string): ParsedMyKad {
  const icRegex = /\b(\d{6}[-\s:.]?\d{2}[-\s:.]?\d{4})\b/;
  const icMatch = text.match(icRegex);
  let ic = '';
  if (icMatch) {
    const digits = icMatch[1].replace(/\D/g, '');
    if (digits.length === 12) {
      ic = digits;
    }
  }

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  let name = '';
  let nameIndex = -1;
  const nameKeywords = ['BIN', 'BINTI', 'A/L', 'A/P', 'ANAK'];

  for (let i = 0; i < lines.length; i++) {
    const upperLine = lines[i].toUpperCase();
    for (const keyword of nameKeywords) {
      if (new RegExp(`\\b${keyword}\\b`).test(upperLine)) {
        name = lines[i];
        nameIndex = i;
        break;
      }
    }
    if (nameIndex !== -1) break;
  }

  if (name) {
    name = name
      .replace(/[^a-zA-Z\s'@/-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const addressParts: string[] = [];
  const stopWords = [
    'ISLAM',
    'WARGANEGARA',
    'LELAKI',
    'PEREMPUAN',
    'MYKAD',
    'KAD PENGENALAN',
    'MALAYSIA',
    'ISLAMIC',
    'IDENTITY CARD',
    'CARD',
  ];
  const addrKeywords = [
    'JALAN',
    'JLN',
    'TAMAN',
    'TMN',
    'FELDA',
    'KOTA',
    'JOHOR',
    'TIMUR',
    'BARAT',
    'UTARA',
    'SELATAN',
    'KAMPUNG',
    'KG',
    'BLOK',
    'LORONG',
    'NO',
    'LOT',
    'KEDAH',
    'KELANTAN',
    'SELANGOR',
    'PERAK',
    'PAHANG',
    'TERENGGANU',
    'MELAKA',
    'NEGERI',
    'SEMBILAN',
    'KUALA',
    'LUMPUR',
    'PUTRAJAYA',
    'LABUAN',
    'SABAH',
    'SARAWAK',
    'TINGGI',
    'FELCRA',
    'PERSIARAN',
    'BANDAR',
  ];

  if (nameIndex !== -1) {
    for (let i = nameIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      const upperLine = line.toUpperCase();
      const symbols = (line.match(/[^a-zA-Z0-9\s]/g) || []).length;
      if (symbols > line.length * 0.6) continue;

      const hasAddrKeyword = addrKeywords.some((k) => upperLine.includes(k));
      const hasNumber = /\d/.test(line);
      const hasStopWord = stopWords.some((sw) =>
        new RegExp(`\\b${sw}\\b`).test(upperLine)
      );

      if (hasStopWord && !hasNumber && !hasAddrKeyword) continue;

      if (hasAddrKeyword || hasNumber) {
        let cleanedLine = line;
        stopWords.forEach((sw) => {
          cleanedLine = cleanedLine.replace(new RegExp(`\\b${sw}\\b`, 'gi'), '');
        });
        cleanedLine = cleanedLine
          .replace(/[^a-zA-Z0-9\s,.\-/]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleanedLine.length > 2) {
          addressParts.push(cleanedLine);
        }
      }
    }
  }

  if (addressParts.length === 0) {
    const strongMarkers = [
      'FELDA',
      'TAMAN',
      'KOTA',
      'JALAN',
      'KAMPUNG',
      'BLOK',
      'JOHOR',
      'SELANGOR',
      'BANDAR',
    ];
    for (const line of lines) {
      const upper = line.toUpperCase();
      if (
        strongMarkers.some((m) => upper.includes(m)) ||
        (/\d/.test(line) && (upper.includes('NO') || upper.includes('LOT')))
      ) {
        const cleaned = line.replace(/[^a-zA-Z0-9\s,.\-/]/g, ' ').trim();
        if (cleaned !== name && cleaned.length > 3 && !addressParts.includes(cleaned)) {
          addressParts.push(cleaned);
        }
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

export async function runMyKadOcr(
  imageDataUrl: string,
  onProgress?: (statusText: string) => void
): Promise<ParsedMyKad> {
  onProgress?.('Meningkatkan kontras imej...');
  const processed = await preprocessImageForOcr(imageDataUrl);
  onProgress?.('Mengekstrak teks daripada Kad Pengenalan...');

  const result = await Tesseract.recognize(processed, 'ind+eng', {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        onProgress?.(`Membaca teks... ${Math.round(m.progress * 100)}%`);
      }
    },
  });

  return parseMyKadText(result.data.text);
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
