// 零依賴標準 QR Code 產生器 (ISO/IEC 18004, Byte Mode, ECC Level L, Version 1-5)
// 專為區網 URL 設計（最高支援 106 bytes），直接繪製到 HTML Canvas

const VERSION_SPECS = [
  null,
  { size: 21, total: 26,  data: 19,  ecc: 7,  align: [] },
  { size: 25, total: 44,  data: 34,  ecc: 10, align: [6, 18] },
  { size: 29, total: 70,  data: 55,  ecc: 15, align: [6, 22] },
  { size: 33, total: 100, data: 80,  ecc: 20, align: [6, 26] },
  { size: 37, total: 134, data: 108, ecc: 26, align: [6, 30] },
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, eccLen) {
  const gen = rsGeneratorPoly(eccLen);
  const rem = new Uint8Array(eccLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[eccLen - 1] = 0;
    for (let j = 0; j < eccLen; j++) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function computeFormatBits(mask) {
  // ECC Level L = 0b01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function maskCondition(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
    case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
    case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    default: return false;
  }
}

export function encodeQR(text) {
  const bytes = new TextEncoder().encode(text);
  let version = -1;
  for (let v = 1; v < VERSION_SPECS.length; v++) {
    // 4-bit mode + 8-bit length = 12 bits = 2 bytes overhead (safe margin)
    if (bytes.length <= VERSION_SPECS[v].data - 2) {
      version = v;
      break;
    }
  }
  if (version === -1) throw new Error('QR text too long for v1-v5');

  const spec = VERSION_SPECS[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Mode: Byte (0100), Count: 8 bits
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const dataBitCap = spec.data * 8;
  const termLen = Math.min(4, dataBitCap - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords = new Uint8Array(spec.data);
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i * 8 + j];
    dataCodewords[i] = byte;
  }
  const padBytes = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < spec.data; i++, p ^= 1) {
    dataCodewords[i] = padBytes[p];
  }

  const eccCodewords = rsComputeEcc(dataCodewords, spec.ecc);
  const allCodewords = new Uint8Array(spec.total);
  allCodewords.set(dataCodewords, 0);
  allCodewords.set(eccCodewords, spec.data);

  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Uint8Array(n));
  const isFunc = Array.from({ length: n }, () => new Uint8Array(n));

  const setFunc = (r, c, val) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      modules[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    }
  };

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (isBorder || isCenter) ? 1 : 0);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFunc(6, i, i % 2 === 0 ? 1 : 0);
    setFunc(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Alignment patterns
  const pos = spec.align;
  for (let i = 0; i < pos.length; i++) {
    for (let j = 0; j < pos.length; j++) {
      const r0 = pos[i];
      const c0 = pos[j];
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(r0 + dr, c0 + dc, dist !== 1 ? 1 : 0);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, 0);
      setFunc(i, 8, 0);
    }
  }
  for (let i = 0; i < 8; i++) setFunc(8, n - 1 - i, 0);
  for (let i = 0; i < 7; i++) setFunc(n - 1 - i, 8, 0);
  setFunc(n - 8, 8, 1); // dark module

  // Place data bits in upward/downward zigzag
  let bitIdx = 0;
  const totalBits = allCodewords.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((n - 1 - right) >> 1) % 2 === 0;
    for (let vert = 0; vert < n; vert++) {
      const r = upward ? n - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunc[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (allCodewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          modules[r][c] = bit;
        }
      }
    }
  }

  // Pick mask 0..7 with lowest balance penalty (fast & clean)
  let bestMask = 0;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    let dark = 0;
    let runs = 0;
    for (let r = 0; r < n; r++) {
      let prev = -1;
      let runLen = 0;
      for (let c = 0; c < n; c++) {
        const v = isFunc[r][c] ? modules[r][c] : modules[r][c] ^ (maskCondition(m, r, c) ? 1 : 0);
        dark += v;
        if (v === prev) {
          runLen++;
          if (runLen === 5) runs += 3;
          else if (runLen > 5) runs += 1;
        } else {
          prev = v;
          runLen = 1;
        }
      }
    }
    const ratioPenalty = Math.abs(dark * 20 - n * n * 10);
    const score = runs + ratioPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestMask = m;
    }
  }

  // Apply chosen mask
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!isFunc[r][c] && maskCondition(bestMask, r, c)) {
        modules[r][c] ^= 1;
      }
    }
  }

  // Write format info bits
  const fmt = computeFormatBits(bestMask);
  for (let i = 0; i <= 5; i++) modules[8][i] = (fmt >> (14 - i)) & 1;
  modules[8][7] = (fmt >> 8) & 1;
  modules[8][8] = (fmt >> 7) & 1;
  modules[7][8] = (fmt >> 6) & 1;
  for (let i = 9; i < 15; i++) modules[14 - i][8] = (fmt >> (14 - i)) & 1;

  for (let i = 0; i < 8; i++) modules[8][n - 1 - i] = (fmt >> i) & 1;
  for (let i = 0; i < 7; i++) modules[n - 1 - i][8] = (fmt >> (14 - i)) & 1;
  modules[n - 8][8] = 1;

  return { size: n, modules };
}

export function renderQRToCanvas(canvas, text, options = {}) {
  const {
    dark = '#061018',
    light = '#e9fbff',
    quietZone = 3,
    pixelSize = 180,
  } = options;

  const { size, modules } = encodeQR(text);
  const totalModules = size + quietZone * 2;
  const scale = Math.max(2, Math.floor(pixelSize / totalModules));
  const dim = totalModules * scale;

  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, dim, dim);

  ctx.fillStyle = dark;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        ctx.fillRect((c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
      }
    }
  }
}
