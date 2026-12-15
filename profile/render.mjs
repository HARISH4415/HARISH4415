import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT, 'README.md');

const FONT_REGULAR_PATH = path.join(
  ROOT,
  'node_modules',
  '@fontsource',
  'jetbrains-mono',
  'files',
  'jetbrains-mono-latin-400-normal.woff2',
);
const FONT_BOLD_PATH = path.join(
  ROOT,
  'node_modules',
  '@fontsource',
  'jetbrains-mono',
  'files',
  'jetbrains-mono-latin-700-normal.woff2',
);

const LOOP_SECONDS = 12;

// ---------------------------------------------------------------------------
// XML / Color / Math Utilities
// ---------------------------------------------------------------------------

function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function mixHex(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

function buildPortraitShades(palette, mode) {
  // Returns 7 shades ordered from darkest (index 0 = hair/shadows) to brightest (index 6 = skin highlight)
  const sq = palette.squares;
  if (mode === 'light') {
    const darkest = mixHex(sq[4], '#1A0203', 0.45);
    const brightest = mixHex(sq[1], '#FFFFFF', 0.22);
    return [
      darkest,
      mixHex(darkest, sq[4], 0.55),
      sq[4],
      mixHex(sq[4], sq[3], 0.5),
      sq[3],
      sq[2],
      brightest,
    ];
  }
  const darkest = mixHex(sq[0], sq[1], 0.45);
  const brightest = mixHex(sq[4], '#FFFFFF', 0.35);
  return [
    darkest,
    sq[1],
    sq[2],
    mixHex(sq[2], sq[3], 0.55),
    sq[3],
    sq[4],
    brightest,
  ];
}

function buildLanguagePalette(palette, mode) {
  const sq = palette.squares;
  if (mode === 'light') {
    return [
      sq[4],
      sq[3],
      sq[2],
      mixHex(sq[3], palette.secondaryText, 0.45),
      sq[1],
      mixHex(sq[0], palette.secondaryText, 0.25),
    ];
  }
  return [
    sq[4],
    sq[3],
    sq[2],
    mixHex(sq[4], palette.secondaryText, 0.35),
    sq[1],
    mixHex(sq[0], palette.secondaryText, 0.25),
  ];
}

function seededFloat(seed) {
  let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function shortHash(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 7);
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const word of words) {
    if (!cur) {
      cur = word;
    } else if (cur.length + 1 + word.length <= maxChars) {
      cur += ' ' + word;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------------------
// 5x7 Pixel Font (uppercase A-Z, digits 0-9, space, hyphen, underscore)
// ---------------------------------------------------------------------------

const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// ---------------------------------------------------------------------------
// Icons (simple-icons + crisp line icon fallbacks)
// ---------------------------------------------------------------------------

const ICON_ALIAS = {
  python: 'python',
  java: 'openjdk',
  dart: 'dart',
  flutter: 'flutter',
  javascript: 'javascript',
  'vue.js': 'vuedotjs',
  vue: 'vuedotjs',
  fastapi: 'fastapi',
  supabase: 'supabase',
  postgresql: 'postgresql',
  tensorflow: 'tensorflow',
  'scikit-learn': 'scikitlearn',
  pandas: 'pandas',
  numpy: 'numpy',
  html5: 'html5',
  css3: 'css',
  css: 'css',
  git: 'git',
  github: 'github',
  instagram: 'instagram',
  x: 'x',
  typescript: 'typescript',
  react: 'react',
  'node.js': 'nodedotjs',
  nodejs: 'nodedotjs',
  docker: 'docker',
  mongodb: 'mongodb',
  keras: 'keras',
  firebase: 'firebase',
  tailwind: 'tailwindcss',
  tailwindcss: 'tailwindcss',
};

const LINE_ICONS = {
  linkedin: (color) =>
    `<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="${color}" stroke-width="1.8"/>` +
    `<circle cx="8" cy="8.2" r="1.1" fill="${color}"/>` +
    `<line x1="8" y1="11.2" x2="8" y2="16.8" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M12 16.8v-4.1a2.3 2.3 0 0 1 4.6 0v4.1" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<line x1="12" y1="11.2" x2="12" y2="16.8" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>`,
  email: (color) =>
    `<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="${color}" stroke-width="1.8"/>` +
    `<polyline points="3.5,6 12,13 20.5,6" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  fallback: (color) =>
    `<rect x="4" y="4" width="6.5" height="6.5" rx="1.5" fill="none" stroke="${color}" stroke-width="1.8"/>` +
    `<rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" fill="none" stroke="${color}" stroke-width="1.8"/>` +
    `<rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" fill="none" stroke="${color}" stroke-width="1.8"/>` +
    `<rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" fill="${color}"/>`,
};

function renderIconSvg(name, x, y, size, color) {
  const key = name.toLowerCase().trim();
  const slug = ICON_ALIAS[key] || key.replace(/[^a-z0-9]/g, '');
  const exportName = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1);
  const siIcon = simpleIcons[exportName];
  const scale = size / 24;

  if (siIcon?.path) {
    return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})"><path d="${siIcon.path}" fill="${color}"/></g>`;
  }

  const lineFn = LINE_ICONS[key] || LINE_ICONS[slug] || LINE_ICONS.fallback;
  return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})">${lineFn(color)}</g>`;
}

// ---------------------------------------------------------------------------
// Portrait Sampling (40x40 rounded squares, 7 shades, plain bg -> empty)
// ---------------------------------------------------------------------------

async function buildPortraitGrid(photoRelPath) {
  const absPath = path.resolve(ROOT, photoRelPath);
  const img = sharp(absPath);
  const meta = await img.metadata();
  const w = meta.width;
  const h = meta.height;

  // Crop centered slightly higher to frame the head & shoulders cleanly
  const cropSize = Math.round(Math.min(w, h) * 0.72);
  const cropLeft = Math.round((w - cropSize) / 2);
  const cropTop = Math.round((h - cropSize) * 0.24);

  const GRID = 40;
  const { data } = await sharp(absPath)
    .extract({ left: cropLeft, top: cropTop, width: cropSize, height: cropSize })
    .resize(GRID, GRID, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const origCx = w / 2;
  const origCy = h / 2;
  const circleRadius = Math.min(w, h) * 0.425;

  const rawCells = [];
  const portraitLumas = [];

  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const idx = (row * GRID + col) * 3;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Map grid cell center back to original image coordinates to check circle mask
      const origX = cropLeft + ((col + 0.5) / GRID) * cropSize;
      const origY = cropTop + ((row + 0.5) / GRID) * cropSize;
      const dist = Math.hypot(origX - origCx, origY - origCy);

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      const isOuterBg = dist > circleRadius;
      const isInnerWhiteBg = luma > 224 && sat < 28;

      if (isOuterBg || isInnerWhiteBg) {
        rawCells.push({ row, col, empty: true, luma: 0 });
      } else {
        rawCells.push({ row, col, empty: false, luma });
        portraitLumas.push(luma);
      }
    }
  }

  portraitLumas.sort((a, b) => a - b);
  const lo = portraitLumas[Math.floor(portraitLumas.length * 0.04)] ?? 0;
  const hi = portraitLumas[Math.floor(portraitLumas.length * 0.96)] ?? 255;
  const span = Math.max(1, hi - lo);

  return rawCells.map((cell) => {
    if (cell.empty) return { row: cell.row, col: cell.col, shade: 0 };
    const norm = Math.max(0, Math.min(1, (cell.luma - lo) / span));
    // Gamma boost slightly so midtone facial features have crisp contrast across 7 shades
    const curved = Math.pow(norm, 0.9);
    const shade = Math.min(7, Math.max(1, Math.floor(curved * 7) + 1));
    return { row: cell.row, col: cell.col, shade };
  });
}

// ---------------------------------------------------------------------------
// Data Normalization & Sample Data
// ---------------------------------------------------------------------------

function buildSampleGitHubData(username) {
  const end = new Date('2026-12-15T00:00:00Z');
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);

  // Align start to Sunday so weeks form clean 7-day columns
  while (start.getUTCDay() !== 0) {
    start.setUTCDate(start.getUTCDate() - 1);
  }

  const weeks = [];
  const days = [];
  let cur = new Date(start);
  let weekDays = [];
  let idx = 0;

  while (cur <= end) {
    const dateStr = cur.toISOString().slice(0, 10);
    // Deterministic realistic pattern with an explicit 18-day streak around day 210..227
    let count = 0;
    if (idx >= 210 && idx <= 227) {
      count = 2 + Math.floor(seededFloat(idx + 5) * 6);
    } else if (idx >= 357) {
      count = idx === 364 ? 3 : 1 + Math.floor(seededFloat(idx + 9) * 4);
    } else {
      const r = seededFloat(idx + 17);
      if (r > 0.45) {
        count = Math.min(9, Math.floor(Math.pow(r, 2) * 8) + 1);
      }
    }

    const dayObj = {
      date: dateStr,
      contributionCount: count,
      contributionLevel:
        count === 0 ? 'NONE' : count <= 2 ? 'FIRST_QUARTILE' : count <= 4 ? 'SECOND_QUARTILE' : count <= 6 ? 'THIRD_QUARTILE' : 'FOURTH_QUARTILE',
    };
    days.push(dayObj);
    weekDays.push(dayObj);
    if (weekDays.length === 7) {
      weeks.push({ contributionDays: weekDays });
      weekDays = [];
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    idx++;
  }
  if (weekDays.length > 0) {
    weeks.push({ contributionDays: weekDays });
  }

  const totalContributions = days.reduce((s, d) => s + d.contributionCount, 0);

  return {
    username,
    stats: {
      commits: 412,
      prs: 28,
      issues: 14,
      stars: 36,
      repos: 18,
      followers: 24,
    },
    calendar: {
      totalContributions,
      weeks,
      days,
    },
    languages: [
      { name: 'Python', size: 420000 },
      { name: 'Dart', size: 280000 },
      { name: 'JavaScript', size: 150000 },
      { name: 'Vue', size: 90000 },
      { name: 'Java', size: 60000 },
    ],
  };
}

function computeStreaks(days) {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  let longestLen = 0;
  let longestStart = null;
  let longestEnd = null;
  let longestDates = new Set();

  let runLen = 0;
  let runStart = null;
  let runDates = [];

  for (const d of sorted) {
    if ((d.contributionCount || 0) > 0) {
      if (runLen === 0) runStart = d.date;
      runLen++;
      runDates.push(d.date);
      if (runLen > longestLen) {
        longestLen = runLen;
        longestStart = runStart;
        longestEnd = d.date;
        longestDates = new Set(runDates);
      }
    } else {
      runLen = 0;
      runStart = null;
      runDates = [];
    }
  }

  let currentLen = 0;
  let currentStart = null;
  let currentEnd = null;
  if (sorted.length > 0) {
    let i = sorted.length - 1;
    // Allow today to have 0 contributions if yesterday was active
    if ((sorted[i].contributionCount || 0) === 0 && i > 0 && (sorted[i - 1].contributionCount || 0) > 0) {
      i--;
    }
    if ((sorted[i]?.contributionCount || 0) > 0) {
      currentEnd = sorted[i].date;
      while (i >= 0 && (sorted[i].contributionCount || 0) > 0) {
        currentStart = sorted[i].date;
        currentLen++;
        i--;
      }
    }
  }

  return {
    totalContributions: sorted.reduce((s, d) => s + (d.contributionCount || 0), 0),
    rangeStart: sorted[0]?.date || '',
    rangeEnd: sorted[sorted.length - 1]?.date || '',
    currentLen,
    currentStart,
    currentEnd,
    longestLen,
    longestStart,
    longestEnd,
    longestDates,
  };
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]} ${d}, ${y}`;
}

function computeLanguageShares(languages) {
  if (!languages || languages.length === 0) {
    return [{ name: 'Code', pct: 100 }];
  }
  const total = languages.reduce((s, l) => s + (l.size || 0), 0) || 1;
  const top = languages.slice(0, 5);
  const restSize = languages.slice(5).reduce((s, l) => s + (l.size || 0), 0);
  const items = top.map((l) => ({ name: l.name, raw: (l.size / total) * 100 }));
  if (restSize > 0) {
    items.push({ name: 'Other', raw: (restSize / total) * 100 });
  }

  // Largest-remainder rounding so percentages sum to exact 100 squares
  const floored = items.map((it) => ({
    name: it.name,
    pct: Math.floor(it.raw),
    rem: it.raw - Math.floor(it.raw),
  }));
  let diff = 100 - floored.reduce((s, it) => s + it.pct, 0);
  const order = [...floored].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < diff; i++) {
    order[i % order.length].pct++;
  }
  return floored.filter((it) => it.pct > 0);
}

// ---------------------------------------------------------------------------
// Font Subsetting + SVG Document Wrapper
// ---------------------------------------------------------------------------

let fontRegularBuf = null;
let fontBoldBuf = null;

async function ensureFontsLoaded() {
  if (!fontRegularBuf) {
    fontRegularBuf = await fs.readFile(FONT_REGULAR_PATH);
    fontBoldBuf = await fs.readFile(FONT_BOLD_PATH);
  }
}

async function buildSvgDocument({ width, height, label, palette, extraCss, body, textChars }) {
  await ensureFontsLoaded();
  const uniqueChars = Array.from(new Set((textChars || ' ') + ' ')).join('');
  const [regSub, boldSub] = await Promise.all([
    subsetFont(fontRegularBuf, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(fontBoldBuf, uniqueChars, { targetFormat: 'woff2' }),
  ]);

  const regB64 = regSub.toString('base64');
  const boldB64 = boldSub.toString('base64');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(label)}">
  <style>
    @font-face {
      font-family: 'JetBrains Mono';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,${regB64}) format('woff2');
    }
    @font-face {
      font-family: 'JetBrains Mono';
      font-style: normal;
      font-weight: 700;
      src: url(data:font/woff2;base64,${boldB64}) format('woff2');
    }
    svg {
      font-family: 'JetBrains Mono', monospace;
    }
    text {
      font-family: 'JetBrains Mono', monospace;
    }
    .anim-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqLoop ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes sqLoop {
      0% { opacity: 0; transform: scale(0.25); }
      7% { opacity: 1; transform: scale(1.06); }
      10% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 0; transform: scale(0.25); }
    }
    @keyframes fadeLoop {
      0% { opacity: 0; transform: translateY(4px); }
      10% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      92% { opacity: 0; transform: translateY(3px); }
      100% { opacity: 0; transform: translateY(4px); }
    }
    .anim-fade {
      transform-box: fill-box;
      transform-origin: center;
      animation: fadeLoop ${LOOP_SECONDS}s ease-out infinite both;
    }
    ${extraCss || ''}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
      .anim-sq, .anim-fade {
        opacity: 1 !important;
        transform: none !important;
      }
      .reduced-hide {
        opacity: 0 !important;
      }
      .reduced-show {
        opacity: 1 !important;
        transform: none !important;
        stroke-dashoffset: 0 !important;
      }
    }
  </style>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${palette.card}" stroke="${palette.border}" stroke-width="2"/>
  ${body}
</svg>
`;
}

function sampleBadge(x, y, palette) {
  const label = 'Sample data';
  return {
    svg:
      `<g transform="translate(${x}, ${y})">` +
      `<rect x="0" y="0" width="96" height="22" rx="5" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>` +
      `<rect x="8" y="7" width="8" height="8" rx="2" fill="${palette.squares[3]}"/>` +
      `<text x="22" y="15" font-size="10.5" font-weight="700" fill="${palette.secondaryText}">${label}</text>` +
      `</g>`,
    chars: label,
  };
}

// ---------------------------------------------------------------------------
// Card 1: Header (1280 x 420)
// ---------------------------------------------------------------------------

async function renderHeader(config, palette, mode, portraitGrid) {
  const W = 1280;
  const H = 420;
  const shades = buildPortraitShades(palette, mode);

  // Left 40x40 portrait grid
  const pX = 36;
  const pY = 31;
  const pCell = 7;
  const pStep = 9;
  const portraitRects = portraitGrid
    .map((c) => {
      const fill = c.shade === 0 ? palette.squares[0] : shades[c.shade - 1];
      const baseOp = c.shade === 0 ? ' fill-opacity="0.45"' : '';
      const delay = ((c.row + c.col) * 0.016).toFixed(3);
      return `<rect class="anim-sq" x="${pX + c.col * pStep}" y="${pY + c.row * pStep}" width="${pCell}" height="${pCell}" rx="1.8" fill="${fill}"${baseOp} style="animation-delay:${delay}s"/>`;
    })
    .join('\n    ');

  // Right 5x7 pixel-font name on a 45x9 grid of squares
  const nameUpper = config.name.toUpperCase().slice(0, 8);
  const colsPerChar = 5;
  const letterW = nameUpper.length * colsPerChar + Math.max(0, nameUpper.length - 1);
  const gridCols = Math.max(43, letterW + 6);
  const gridRows = 9;
  const startCol = Math.floor((gridCols - letterW) / 2);

  const nameMask = Array.from({ length: gridRows }, () => Array(gridCols).fill(false));
  for (let li = 0; li < nameUpper.length; li++) {
    const glyph = PIXEL_FONT_5X7[nameUpper[li]] || PIXEL_FONT_5X7[' '];
    const colBase = startCol + li * 6;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === '1') {
          nameMask[r + 1][colBase + c] = true;
        }
      }
    }
  }

  const gX = 434;
  const gY = 86;
  const gCell = 14;
  const gStep = 18;
  const sweepHighlight = mode === 'dark' ? '#FFFFFF' : '#FF8A8E';

  const nameGridSvg = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const x = gX + c * gStep;
      const y = gY + r * gStep;
      const isLetter = nameMask[r][c];
      const randLevel = Math.floor(seededFloat(r * 131 + c * 37 + 11) * 4); // 0..3
      const delayCol = (0.7 + (c / gridCols) * 1.4).toFixed(3);
      const sweepDelay = (2.1 + (c / gridCols) * 0.9).toFixed(3);

      // Base resting empty square
      nameGridSvg.push(
        `<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${palette.squares[0]}" fill-opacity="0.72"/>`,
      );

      // Initial random contribution graph square (fades out as name lights up)
      if (randLevel > 0) {
        const randDelay = ((c * 0.015) + (r * 0.01)).toFixed(3);
        nameGridSvg.push(
          `<rect class="rand-cell reduced-hide" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${palette.squares[randLevel]}" style="animation-delay:${randDelay}s"/>`,
        );
      }

      if (isLetter) {
        nameGridSvg.push(
          `<rect class="name-cell reduced-show" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${palette.squares[4]}" style="animation-delay:${delayCol}s"/>`,
        );
        nameGridSvg.push(
          `<rect class="sweep-cell reduced-hide" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${sweepHighlight}" style="animation-delay:${sweepDelay}s"/>`,
        );
      }
    }
  }

  const topTag = `@${config.username} // README.md`;
  const roleLines = wrapText(config.role, 58).slice(0, 2);
  const roleSvg = roleLines
    .map(
      (line, idx) =>
        `<text class="anim-fade" x="${gX}" y="${288 + idx * 29}" font-size="20" font-weight="700" fill="${palette.text}" style="animation-delay:${(1.6 + idx * 0.15).toFixed(2)}s">${escXml(line)}</text>`,
    )
    .join('\n  ');

  const locY = roleLines.length > 1 ? 362 : 336;
  const locText = config.location;
  const handleText = `github.com/${config.username}`;

  const extraCss = `
    .rand-cell {
      animation: randPhase ${LOOP_SECONDS}s ease-in-out infinite both;
    }
    @keyframes randPhase {
      0% { opacity: 0.9; }
      10% { opacity: 0.9; }
      20% { opacity: 0; }
      88% { opacity: 0; }
      95% { opacity: 0.9; }
      100% { opacity: 0.9; }
    }
    .name-cell {
      transform-box: fill-box;
      transform-origin: center;
      animation: nameLight ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes nameLight {
      0% { opacity: 0; transform: scale(0.35); }
      8% { opacity: 1; transform: scale(1.08); }
      12% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.4); }
      100% { opacity: 0; transform: scale(0.35); }
    }
    .sweep-cell {
      opacity: 0;
      animation: lightSweep ${LOOP_SECONDS}s ease-in-out infinite both;
    }
    @keyframes lightSweep {
      0%, 10% { opacity: 0; }
      16% { opacity: 0.65; }
      24% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  const body = `
  <g>
    ${portraitRects}
  </g>
  <g class="anim-fade" style="animation-delay:0.1s">
    <rect x="${gX}" y="44" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
    <text x="${gX + 20}" y="54" font-size="13" font-weight="700" fill="${palette.secondaryText}">${escXml(topTag)}</text>
  </g>
  <g>
    ${nameGridSvg.join('\n    ')}
  </g>
  ${roleSvg}
  <g class="anim-fade" style="animation-delay:1.95s">
    <rect x="${gX}" y="${locY - 12}" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
    <rect x="${gX + 4}" y="${locY - 8}" width="4" height="4" rx="1" fill="${palette.card}"/>
    <text x="${gX + 20}" y="${locY - 1}" font-size="14" font-weight="400" fill="${palette.secondaryText}">${escXml(locText)}  ·  ${escXml(handleText)}</text>
  </g>
  `;

  const textChars = topTag + roleLines.join('') + locText + handleText + ' ·';
  return buildSvgDocument({
    width: W,
    height: H,
    label: `${config.name} GitHub profile header card`,
    palette,
    extraCss,
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 2: About — git log --graph (1280 x 300)
// ---------------------------------------------------------------------------

async function renderAbout(config, palette) {
  const W = 1280;
  const H = 300;
  const commits = config.about.slice(0, 4);
  const startY = 92;
  const rowGap = 52;
  const trunkX = 52;
  const lineLen = (commits.length - 1) * rowGap;

  const headerCmd = '$ git log --graph --oneline -n 4';
  const rowsSvg = [];
  let textChars = headerCmd + '(HEAD -> main)';

  commits.forEach((c, i) => {
    const y = startY + i * rowGap;
    const hash = shortHash(c.message + c.date);
    const delay = (0.2 + i * 0.35).toFixed(2);
    const isHead = i === 0;
    const msg = c.message;
    const date = c.date;
    textChars += hash + msg + date;

    const badgeSvg = isHead
      ? `<rect x="176" y="${y - 14}" width="126" height="22" rx="5" fill="${palette.squares[3]}" fill-opacity="0.16" stroke="${palette.squares[3]}" stroke-width="1"/>` +
        `<text x="184" y="${y + 1}" font-size="11.5" font-weight="700" fill="${palette.squares[4]}">(HEAD -&gt; main)</text>`
      : '';
    const msgX = isHead ? 314 : 176;
    const maxMsgLen = isHead ? 76 : 88;
    const clippedMsg = msg.length > maxMsgLen ? msg.slice(0, maxMsgLen - 1) + '…' : msg;
    textChars += '…';

    rowsSvg.push(`
    <g class="anim-fade" style="animation-delay:${delay}s">
      <rect class="anim-sq" x="${trunkX - 7}" y="${y - 7}" width="14" height="14" rx="3.5" fill="${isHead ? palette.squares[4] : palette.squares[2]}" stroke="${palette.card}" stroke-width="2" style="animation-delay:${delay}s"/>
      <text x="82" y="${y + 4}" font-size="14" font-weight="700" fill="${palette.squares[3]}">${escXml(hash)}</text>
      ${badgeSvg}
      <text x="${msgX}" y="${y + 4}" font-size="14.5" font-weight="${isHead ? '700' : '400'}" fill="${palette.text}">${escXml(clippedMsg)}</text>
      <rect x="1116" y="${y - 13}" width="128" height="22" rx="5" fill="${palette.squares[0]}"/>
      <text x="1180" y="${y + 2}" text-anchor="middle" font-size="12" font-weight="700" fill="${palette.secondaryText}">${escXml(date)}</text>
    </g>`);
  });

  const extraCss = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes drawBranch {
      0% { stroke-dashoffset: ${lineLen}; opacity: 0.2; }
      4% { opacity: 1; }
      18% { stroke-dashoffset: 0; opacity: 1; }
      84% { stroke-dashoffset: 0; opacity: 1; }
      92% { stroke-dashoffset: ${lineLen}; opacity: 0; }
      100% { stroke-dashoffset: ${lineLen}; opacity: 0; }
    }
  `;

  const body = `
  <g>
    <rect x="36" y="28" width="10" height="10" rx="2.5" fill="${palette.squares[4]}"/>
    <rect x="52" y="28" width="10" height="10" rx="2.5" fill="${palette.squares[2]}"/>
    <rect x="68" y="28" width="10" height="10" rx="2.5" fill="${palette.squares[1]}"/>
    <text x="90" y="38" font-size="13.5" font-weight="700" fill="${palette.secondaryText}">${escXml(headerCmd)}</text>
    <line x1="36" y1="54" x2="1244" y2="54" stroke="${palette.border}" stroke-width="1"/>
  </g>
  <line class="branch-line reduced-show" x1="${trunkX}" y1="${startY}" x2="${trunkX}" y2="${startY + lineLen}" stroke="${palette.squares[3]}" stroke-width="3" stroke-linecap="round"/>
  ${rowsSvg.join('\n')}
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: 'About git log graph',
    palette,
    extraCss,
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 3: Stack — 8 square tiles per row, flipping in (1280 x 356)
// ---------------------------------------------------------------------------

async function renderStack(config, palette) {
  const W = 1280;
  const tools = config.stack.slice(0, 16);
  const cols = 8;
  const rows = Math.ceil(tools.length / cols);
  const tile = 120;
  const gapX = 34;
  const gapY = 20;
  const gridW = cols * tile + (cols - 1) * gapX;
  const startX = Math.round((W - gridW) / 2);
  const startY = 76;
  const H = startY + rows * tile + Math.max(0, rows - 1) * gapY + 34;

  const title = 'TECH STACK';
  const subtitle = `${tools.length} tools in rotation`;
  let textChars = title + subtitle;

  const tilesSvg = tools.map((tool, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = startX + c * (tile + gapX);
    const y = startY + r * (tile + gapY);
    const delay = (0.1 + idx * 0.085).toFixed(3);
    textChars += tool;

    const iconColor = palette.squares[4];
    const iconSvg = renderIconSvg(tool, x + 40, y + 22, 40, iconColor);

    return `
    <g class="flip-tile reduced-show" style="animation-delay:${delay}s">
      <rect x="${x}" y="${y}" width="${tile}" height="${tile}" rx="12" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1.5"/>
      <rect x="${x + 10}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${palette.squares[2]}"/>
      ${iconSvg}
      <text x="${x + tile / 2}" y="${y + 94}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${palette.text}">${escXml(tool)}</text>
    </g>`;
  });

  const extraCss = `
    .flip-tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: flipTile ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes flipTile {
      0% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
      7% { opacity: 1; transform: scaleX(1.04) scaleY(1); }
      10% { opacity: 1; transform: scaleX(1) scaleY(1); }
      84% { opacity: 1; transform: scaleX(1) scaleY(1); }
      92% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
      100% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
    }
  `;

  const body = `
  <rect x="41" y="28" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="61" y="39" font-size="14" font-weight="700" fill="${palette.text}">${title}</text>
  <text x="1239" y="39" text-anchor="end" font-size="12.5" font-weight="400" fill="${palette.secondaryText}">${escXml(subtitle)}</text>
  ${tilesSvg.join('\n')}
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: 'Tech stack square tiles',
    palette,
    extraCss,
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 4: Stats — Half width (630 x 340), log-scale block towers dropping in
// ---------------------------------------------------------------------------

async function renderStats(ghData, palette, isSampleData) {
  const W = 630;
  const H = 340;
  const metrics = [
    { label: 'Commits', value: ghData.stats.commits },
    { label: 'PRs', value: ghData.stats.prs },
    { label: 'Issues', value: ghData.stats.issues },
    { label: 'Stars', value: ghData.stats.stars },
    { label: 'Repos', value: ghData.stats.repos },
  ];

  const maxRef = Math.max(500, ...metrics.map((m) => m.value));
  const maxBlocks = 10;
  const blockW = 64;
  const blockH = 14;
  const blockGap = 4;
  const baseY = 278;
  const colStep = 110;
  const startX = 63;

  const title = 'GITHUB STATS';
  let textChars = title;
  const towersSvg = [];

  metrics.forEach((m, colIdx) => {
    const cx = startX + colIdx * colStep;
    const bx = cx - blockW / 2;
    const count =
      m.value <= 0
        ? 0
        : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / Math.log10(maxRef + 1)) * (maxBlocks - 1)) + 1));

    textChars += m.label + String(m.value);

    // Subtle track slot squares behind tower
    for (let b = 0; b < maxBlocks; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      towersSvg.push(
        `<rect x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${palette.squares[0]}" fill-opacity="0.42"/>`,
      );
    }

    for (let b = 0; b < count; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      const ratio = count === 1 ? 1 : b / (count - 1);
      const shadeIdx = ratio < 0.34 ? 1 : ratio < 0.67 ? 2 : ratio < 0.9 ? 3 : 4;
      const delay = (0.15 + colIdx * 0.16 + b * 0.065).toFixed(3);
      towersSvg.push(
        `<rect class="drop-block reduced-show" x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${palette.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`,
      );
    }

    const numY = baseY - count * (blockH + blockGap) - 10;
    const numDelay = (0.25 + colIdx * 0.16 + count * 0.065).toFixed(3);
    towersSvg.push(
      `<text class="anim-fade" x="${cx}" y="${numY}" text-anchor="middle" font-size="16" font-weight="700" fill="${palette.text}" style="animation-delay:${numDelay}s">${m.value}</text>`,
    );
    towersSvg.push(
      `<text x="${cx}" y="${baseY + 22}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${palette.secondaryText}">${escXml(m.label)}</text>`,
    );
  });

  let badgeSvg = '';
  if (isSampleData) {
    const b = sampleBadge(W - 124, 22, palette);
    badgeSvg = b.svg;
    textChars += b.chars;
  }

  const extraCss = `
    .drop-block {
      transform-box: fill-box;
      transform-origin: center;
      animation: dropBlock ${LOOP_SECONDS}s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    @keyframes dropBlock {
      0% { opacity: 0; transform: translateY(-28px) scale(0.9); }
      7% { opacity: 1; transform: translateY(2px) scale(1); }
      10% { opacity: 1; transform: translateY(0) scale(1); }
      84% { opacity: 1; transform: translateY(0) scale(1); }
      92% { opacity: 0; transform: translateY(8px) scale(0.85); }
      100% { opacity: 0; transform: translateY(-28px) scale(0.9); }
    }
  `;

  const body = `
  <rect x="28" y="27" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="48" y="38" font-size="14" font-weight="700" fill="${palette.text}">${title}</text>
  ${badgeSvg}
  <line x1="28" y1="282" x2="${W - 28}" y2="282" stroke="${palette.border}" stroke-width="1.5"/>
  ${towersSvg.join('\n  ')}
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: 'GitHub stats log-scale block towers',
    palette,
    extraCss,
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 5: Languages — Half width (630 x 340), 10x10 grid (1 square = 1%)
// ---------------------------------------------------------------------------

async function renderLanguages(ghData, palette, mode, isSampleData) {
  const W = 630;
  const H = 340;
  const shares = computeLanguageShares(ghData.languages);
  const langColors = buildLanguagePalette(palette, mode);

  const cellsColors = [];
  shares.forEach((s, idx) => {
    const color = langColors[idx % langColors.length];
    for (let k = 0; k < s.pct; k++) {
      cellsColors.push(color);
    }
  });
  while (cellsColors.length < 100) {
    cellsColors.push(palette.squares[0]);
  }

  const gridX = 32;
  const gridY = 80;
  const cell = 18;
  const step = 22;

  const gridSvg = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gridX + c * step;
    const y = gridY + r * step;
    const delay = (0.1 + i * 0.017).toFixed(3);
    gridSvg.push(
      `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${palette.squares[0]}" fill-opacity="0.45"/>`,
    );
    gridSvg.push(
      `<rect class="anim-sq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${cellsColors[i]}" style="animation-delay:${delay}s"/>`,
    );
  }

  const title = 'LANGUAGES';
  let textChars = title + '%';
  const legendX = 284;
  const legendY = 92;
  const legendRowGap = 36;

  const legendSvg = shares.map((s, idx) => {
    const y = legendY + idx * legendRowGap;
    const color = langColors[idx % langColors.length];
    const delay = (0.3 + idx * 0.14).toFixed(2);
    const pctText = `${s.pct}%`;
    textChars += s.name + pctText;
    const trackW = W - 32 - (legendX + 24);
    const barW = Math.max(8, Math.round((s.pct / 100) * trackW));
    return `
    <g class="anim-fade" style="animation-delay:${delay}s">
      <rect x="${legendX}" y="${y - 11}" width="14" height="14" rx="3.5" fill="${color}"/>
      <text x="${legendX + 24}" y="${y}" font-size="13.5" font-weight="700" fill="${palette.text}">${escXml(s.name)}</text>
      <text x="${W - 32}" y="${y}" text-anchor="end" font-size="13.5" font-weight="700" fill="${palette.secondaryText}">${pctText}</text>
      <rect x="${legendX + 24}" y="${y + 7}" width="${trackW}" height="4" rx="2" fill="${palette.squares[0]}"/>
      <rect x="${legendX + 24}" y="${y + 7}" width="${barW}" height="4" rx="2" fill="${color}"/>
    </g>`;
  });

  let badgeSvg = '';
  if (isSampleData) {
    const b = sampleBadge(W - 124, 22, palette);
    badgeSvg = b.svg;
    textChars += b.chars;
  }

  const body = `
  <rect x="28" y="27" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="48" y="38" font-size="14" font-weight="700" fill="${palette.text}">${title}</text>
  ${badgeSvg}
  ${gridSvg.join('\n  ')}
  ${legendSvg.join('\n  ')}
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: 'Languages 10x10 percentage grid',
    palette,
    extraCss: '',
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 6: Streak — Full year graph + longest streak highlight + metrics (1280 x 268)
// ---------------------------------------------------------------------------

async function renderStreak(ghData, palette, mode, isSampleData) {
  const W = 1280;
  const H = 268;
  const weeks = ghData.calendar.weeks || [];
  const streak = computeStreaks(ghData.calendar.days || []);

  const graphX = 36;
  const graphY = 92;
  const cell = 12;
  const step = 15;

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabels = [];
  let lastMonth = -1;

  const dayRects = [];
  const streakOverlay = [];
  const streakDatesOrder = Array.from(streak.longestDates).sort();
  const streakOrderMap = new Map(streakDatesOrder.map((d, i) => [d, i]));

  let textChars = 'CONTRIBUTION STREAKTotal ContributionsCurrent StreakLongest Streakdaysday';

  const maxCount = Math.max(
    4,
    ...(ghData.calendar.days || []).map((d) => d.contributionCount || 0),
  );

  weeks.slice(-53).forEach((week, wIdx) => {
    const days = week.contributionDays || [];
    if (days[0]?.date) {
      const m = Number(days[0].date.slice(5, 7)) - 1;
      if (m !== lastMonth && wIdx < 50) {
        lastMonth = m;
        const mLabel = months[m];
        textChars += mLabel;
        monthLabels.push(
          `<text x="${graphX + wIdx * step}" y="${graphY - 10}" font-size="11" font-weight="400" fill="${palette.secondaryText}">${mLabel}</text>`,
        );
      }
    }

    days.forEach((day, dIdx) => {
      const x = graphX + wIdx * step;
      const y = graphY + dIdx * step;
      const c = day.contributionCount || 0;
      let level = 0;
      if (c > 0) {
        const ratio = c / maxCount;
        level = ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.78 ? 3 : 4;
      }
      const delay = (0.08 + wIdx * 0.022 + dIdx * 0.01).toFixed(3);
      dayRects.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${palette.squares[0]}" fill-opacity="0.4"/>`,
      );
      dayRects.push(
        `<rect class="anim-sq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${palette.squares[level]}" style="animation-delay:${delay}s"/>`,
      );

      if (streakOrderMap.has(day.date)) {
        const sIdx = streakOrderMap.get(day.date);
        const sDelay = (1.65 + sIdx * (1.25 / Math.max(1, streakDatesOrder.length))).toFixed(3);
        const hiColor = mode === 'dark' ? '#FFD1D3' : '#7A0408';
        streakOverlay.push(
          `<rect class="streak-hi reduced-show" x="${x - 1}" y="${y - 1}" width="${cell + 2}" height="${cell + 2}" rx="3" fill="${palette.squares[4]}" stroke="${hiColor}" stroke-width="1.5" style="animation-delay:${sDelay}s"/>`,
        );
      }
    });
  });

  // Legend below graph
  const legendY = graphY + 7 * step + 14;
  const legendItems = ['Less', ...palette.squares, 'More'];
  textChars += 'LessMore';
  const legendSvg =
    `<text x="${graphX}" y="${legendY + 10}" font-size="11" fill="${palette.secondaryText}">Less</text>` +
    palette.squares
      .map(
        (c, i) =>
          `<rect x="${graphX + 34 + i * 16}" y="${legendY}" width="12" height="12" rx="2.5" fill="${c}"/>`,
      )
      .join('') +
    `<text x="${graphX + 34 + 5 * 16 + 4}" y="${legendY + 10}" font-size="11" fill="${palette.secondaryText}">More</text>`;

  // Right-side streak metrics
  const panelX = 864;
  const totalRange = `${formatShortDate(streak.rangeStart)} – ${formatShortDate(streak.rangeEnd)}`;
  const curVal = `${streak.currentLen} ${streak.currentLen === 1 ? 'day' : 'days'}`;
  const curRange =
    streak.currentLen > 0
      ? `${formatShortDate(streak.currentStart)} – ${formatShortDate(streak.currentEnd)}`
      : 'No active streak';
  const longVal = `${streak.longestLen} ${streak.longestLen === 1 ? 'day' : 'days'}`;
  const longRange =
    streak.longestLen > 0
      ? `${formatShortDate(streak.longestStart)} – ${formatShortDate(streak.longestEnd)}`
      : '—';

  const totalStr = String(streak.totalContributions);
  textChars += totalStr + totalRange + curVal + curRange + longVal + longRange + 'No active streak–—';

  const metrics = [
    { label: 'Total Contributions', val: totalStr, sub: totalRange, delay: '0.45s', accent: palette.squares[3] },
    { label: 'Current Streak', val: curVal, sub: curRange, delay: '0.75s', accent: palette.squares[2] },
    { label: 'Longest Streak', val: longVal, sub: longRange, delay: '1.65s', accent: palette.squares[4] },
  ];

  const metricsSvg = metrics.map((m, idx) => {
    const y = 78 + idx * 58;
    return `
    <g class="anim-fade" style="animation-delay:${m.delay}">
      <rect x="${panelX}" y="${y}" width="380" height="48" rx="8" fill="${palette.squares[0]}" fill-opacity="0.55" stroke="${palette.border}" stroke-width="1"/>
      <rect x="${panelX + 12}" y="${y + 16}" width="14" height="14" rx="3.5" fill="${m.accent}"/>
      <text x="${panelX + 36}" y="${y + 21}" font-size="11.5" font-weight="700" fill="${palette.secondaryText}">${escXml(m.label)}</text>
      <text x="${panelX + 36}" y="${y + 38}" font-size="11" font-weight="400" fill="${palette.secondaryText}">${escXml(m.sub)}</text>
      <text x="${panelX + 366}" y="${y + 31}" text-anchor="end" font-size="18" font-weight="700" fill="${palette.text}">${escXml(m.val)}</text>
    </g>`;
  });

  let badgeSvg = '';
  if (isSampleData) {
    const b = sampleBadge(W - 132, 22, palette);
    badgeSvg = b.svg;
    textChars += b.chars;
  }

  const extraCss = `
    .streak-hi {
      transform-box: fill-box;
      transform-origin: center;
      animation: streakPop ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes streakPop {
      0% { opacity: 0; transform: scale(0.4); }
      4% { opacity: 1; transform: scale(1.22); }
      8% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.4); }
      100% { opacity: 0; transform: scale(0.4); }
    }
  `;

  const body = `
  <rect x="36" y="27" width="12" height="12" rx="3" fill="${palette.squares[4]}"/>
  <text x="56" y="38" font-size="14" font-weight="700" fill="${palette.text}">CONTRIBUTION STREAK</text>
  ${badgeSvg}
  <line x1="844" y1="68" x2="844" y2="${H - 24}" stroke="${palette.border}" stroke-width="1"/>
  ${monthLabels.join('\n  ')}
  ${dayRects.join('\n  ')}
  ${streakOverlay.join('\n  ')}
  ${legendSvg}
  ${metricsSvg.join('\n  ')}
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: 'Contribution graph and streak metrics',
    palette,
    extraCss,
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 7: Projects Heading (1280 x 68) + Project Cards (630 x 210)
// ---------------------------------------------------------------------------

async function renderProjectsHeading(config, palette) {
  const W = 1280;
  const H = 68;
  const title = 'FEATURED PROJECTS';
  const rightNote = `${config.projects.length} repositories · select any card to open on GitHub`;
  const textChars = title + rightNote;

  const squaresSvg = [1, 2, 3, 4]
    .map(
      (lvl, idx) =>
        `<rect class="anim-sq" x="${36 + idx * 16}" y="28" width="12" height="12" rx="3" fill="${palette.squares[lvl]}" style="animation-delay:${(idx * 0.1).toFixed(2)}s"/>`,
    )
    .join('');

  const body = `
  ${squaresSvg}
  <text class="anim-fade" x="110" y="39" font-size="15" font-weight="700" fill="${palette.text}" style="animation-delay:0.25s">${title}</text>
  <text class="anim-fade" x="1244" y="39" text-anchor="end" font-size="12.5" font-weight="400" fill="${palette.secondaryText}" style="animation-delay:0.4s">${escXml(rightNote)}</text>
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: 'Featured Projects section heading',
    palette,
    extraCss: '',
    body,
    textChars,
  });
}

async function renderProjectCard(project, index, palette) {
  const W = 630;
  const H = 210;
  const descLines = wrapText(project.description, 56).slice(0, 3);
  const tags = (project.tags || []).slice(0, 3);
  const baseDelay = index * 0.12;

  let textChars = project.name + project.language + descLines.join('') + tags.join('') + '↗';

  // Micro 2x2 square repo badge
  const badge = [
    [0, 0, 2],
    [1, 0, 4],
    [0, 1, 3],
    [1, 1, 1],
  ]
    .map(
      ([dx, dy, lvl], i) =>
        `<rect class="anim-sq" x="${28 + dx * 9}" y="${28 + dy * 9}" width="7" height="7" rx="1.8" fill="${palette.squares[lvl]}" style="animation-delay:${(baseDelay + i * 0.06).toFixed(2)}s"/>`,
    )
    .join('');

  const descSvg = descLines
    .map(
      (line, i) =>
        `<text class="anim-fade" x="28" y="${88 + i * 22}" font-size="13.5" font-weight="400" fill="${palette.secondaryText}" style="animation-delay:${(baseDelay + 0.25 + i * 0.08).toFixed(2)}s">${escXml(line)}</text>`,
    )
    .join('\n  ');

  let tagX = 28;
  const tagsSvg = tags
    .map((tag, i) => {
      const pillW = tag.length * 8.2 + 22;
      const x = tagX;
      tagX += pillW + 10;
      return (
        `<g class="anim-fade" style="animation-delay:${(baseDelay + 0.45 + i * 0.08).toFixed(2)}s">` +
        `<rect x="${x}" y="156" width="${pillW}" height="26" rx="6" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>` +
        `<text x="${x + pillW / 2}" y="173" text-anchor="middle" font-size="11.5" font-weight="700" fill="${palette.text}">${escXml(tag)}</text>` +
        `</g>`
      );
    })
    .join('\n  ');

  const langWidth = project.language.length * 8.5 + 34;
  const body = `
  ${badge}
  <text class="anim-fade" x="56" y="42" font-size="18" font-weight="700" fill="${palette.text}" style="animation-delay:${(baseDelay + 0.15).toFixed(2)}s">${escXml(project.name)}</text>
  <g class="anim-fade" style="animation-delay:${(baseDelay + 0.2).toFixed(2)}s">
    <rect x="${W - 28 - langWidth}" y="25" width="${langWidth}" height="24" rx="6" fill="${palette.squares[0]}"/>
    <rect x="${W - 28 - langWidth + 9}" y="32" width="10" height="10" rx="2.5" fill="${palette.squares[3]}"/>
    <text x="${W - 28 - langWidth + 25}" y="41" font-size="12" font-weight="700" fill="${palette.text}">${escXml(project.language)}</text>
  </g>
  ${descSvg}
  ${tagsSvg}
  <text class="anim-fade" x="${W - 28}" y="174" text-anchor="end" font-size="15" font-weight="700" fill="${palette.squares[3]}" style="animation-delay:${(baseDelay + 0.6).toFixed(2)}s">↗</text>
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: `Project ${project.name}: ${project.description}`,
    palette,
    extraCss: '',
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 8: Link Buttons (294 x 96)
// ---------------------------------------------------------------------------

async function renderLinkCard(link, index, palette) {
  const W = 294;
  const H = 96;
  const delay = (index * 0.14).toFixed(2);
  const sub = link.label || link.name;
  const clippedSub = sub.length > 20 ? sub.slice(0, 19) + '…' : sub;
  const textChars = link.name + clippedSub + '…';

  const iconSvg = renderIconSvg(link.icon || link.name, 26, 30, 32, palette.squares[4]);

  const cornerSquares = [0, 1, 2]
    .map(
      (i) =>
        `<rect class="anim-sq" x="${W - 46 + i * 11}" y="18" width="7" height="7" rx="1.8" fill="${palette.squares[i + 1]}" style="animation-delay:${(Number(delay) + i * 0.08).toFixed(2)}s"/>`,
    )
    .join('');

  const body = `
  <rect class="anim-sq" x="18" y="22" width="48" height="48" rx="10" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1" style="animation-delay:${delay}s"/>
  <g class="anim-fade" style="animation-delay:${delay}s">
    ${iconSvg}
  </g>
  ${cornerSquares}
  <text class="anim-fade" x="80" y="43" font-size="16" font-weight="700" fill="${palette.text}" style="animation-delay:${(Number(delay) + 0.12).toFixed(2)}s">${escXml(link.name)}</text>
  <text class="anim-fade" x="80" y="64" font-size="11.5" font-weight="400" fill="${palette.secondaryText}" style="animation-delay:${(Number(delay) + 0.22).toFixed(2)}s">${escXml(clippedSub)}</text>
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: `${link.name} link button`,
    palette,
    extraCss: '',
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// Card 9: Footer (1280 x 110)
// ---------------------------------------------------------------------------

async function renderFooter(palette) {
  const W = 1280;
  const H = 110;
  const cmd = '$ git push origin main';
  const doneText = 'Everything up-to-date';
  const textChars = cmd + doneText;

  const barCount = 32;
  const barX = 336;
  const barY = 48;
  const sqSize = 13;
  const sqStep = 18;

  const squaresSvg = [];
  for (let i = 0; i < barCount; i++) {
    const x = barX + i * sqStep;
    const delay = (0.28 + i * 0.045).toFixed(3);
    const shadeIdx = i < 8 ? 1 : i < 18 ? 2 : i < 27 ? 3 : 4;
    squaresSvg.push(
      `<rect x="${x}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${palette.squares[0]}" fill-opacity="0.55"/>`,
    );
    squaresSvg.push(
      `<rect class="anim-sq" x="${x}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${palette.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`,
    );
  }

  const body = `
  <rect class="anim-sq" x="36" y="48" width="12" height="12" rx="3" fill="${palette.squares[3]}" style="animation-delay:0.05s"/>
  <text class="anim-fade" x="58" y="59" font-size="15" font-weight="700" fill="${palette.text}" style="animation-delay:0.1s">${escXml(cmd)}</text>
  ${squaresSvg.join('\n  ')}
  <g class="anim-fade" style="animation-delay:1.82s">
    <rect x="944" y="47" width="14" height="14" rx="3.5" fill="${palette.squares[4]}"/>
    <polyline points="947.5,54 950,56.8 954.8,51.2" fill="none" stroke="${palette.card}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="968" y="59" font-size="15" font-weight="700" fill="${palette.squares[4]}">${escXml(doneText)}</text>
  </g>
  `;

  return buildSvgDocument({
    width: W,
    height: H,
    label: 'git push origin main footer',
    palette,
    extraCss: '',
    body,
    textChars,
  });
}

// ---------------------------------------------------------------------------
// README.md Generator
// ---------------------------------------------------------------------------

function pictureBlock(name, alt, widthAttr) {
  return (
    `<picture>` +
    `<source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">` +
    `<source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg">` +
    `<img src="profile/cards/${name}-light.svg" alt="${escXml(alt)}" width="${widthAttr}">` +
    `</picture>`
  );
}

function buildReadme(config) {
  const lines = [];
  lines.push('<div align="center">');
  lines.push('');
  lines.push(pictureBlock('header', `${config.name} — ${config.role}`, '100%'));
  lines.push('');
  lines.push(pictureBlock('about', `About ${config.name} as git log commit history`, '100%'));
  lines.push('');
  lines.push(pictureBlock('stack', `${config.name}'s tech stack`, '100%'));
  lines.push('');
  lines.push(
    pictureBlock('stats', `${config.username} GitHub stats`, '49%') +
      ' ' +
      pictureBlock('languages', `${config.username} top languages`, '49%'),
  );
  lines.push('');
  lines.push(pictureBlock('streak', `${config.username} contribution graph and streak`, '100%'));
  lines.push('');
  lines.push(pictureBlock('projects-heading', 'Featured Projects', '100%'));
  lines.push('');

  for (let i = 0; i < config.projects.length; i += 2) {
    const pair = config.projects.slice(i, i + 2);
    const pairHtml = pair
      .map((p) => {
        const slug = slugify(p.name);
        return `<a href="${escXml(p.url)}">${pictureBlock(`project-${slug}`, `${p.name} — ${p.description}`, '49%')}</a>`;
      })
      .join(' ');
    lines.push(pairHtml);
    lines.push('');
  }

  const linksHtml = config.links
    .map((l) => {
      const slug = slugify(l.name);
      return `<a href="${escXml(l.url)}">${pictureBlock(`link-${slug}`, `${l.name} (${l.label || l.name})`, '23%')}</a>`;
    })
    .join(' ');
  lines.push(linksHtml);
  lines.push('');
  lines.push(pictureBlock('footer', 'git push origin main — Everything up-to-date', '100%'));
  lines.push('');
  lines.push('</div>');
  lines.push('');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Main Render Pipeline
// ---------------------------------------------------------------------------

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));

  let ghData = null;
  let isSampleData = false;
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    ghData = JSON.parse(raw);
  } catch {
    isSampleData = true;
    ghData = buildSampleGitHubData(config.username);
  }

  const portraitGrid = await buildPortraitGrid(config.photo);
  await fs.mkdir(CARDS_DIR, { recursive: true });

  const outputs = [];

  for (const mode of ['light', 'dark']) {
    const palette = config.colors[mode];

    outputs.push([`header-${mode}.svg`, await renderHeader(config, palette, mode, portraitGrid)]);
    outputs.push([`about-${mode}.svg`, await renderAbout(config, palette)]);
    outputs.push([`stack-${mode}.svg`, await renderStack(config, palette)]);
    outputs.push([`stats-${mode}.svg`, await renderStats(ghData, palette, isSampleData)]);
    outputs.push([`languages-${mode}.svg`, await renderLanguages(ghData, palette, mode, isSampleData)]);
    outputs.push([`streak-${mode}.svg`, await renderStreak(ghData, palette, mode, isSampleData)]);
    outputs.push([`projects-heading-${mode}.svg`, await renderProjectsHeading(config, palette)]);

    for (let i = 0; i < config.projects.length; i++) {
      const p = config.projects[i];
      const slug = slugify(p.name);
      outputs.push([`project-${slug}-${mode}.svg`, await renderProjectCard(p, i, palette)]);
    }

    for (let i = 0; i < config.links.length; i++) {
      const l = config.links[i];
      const slug = slugify(l.name);
      outputs.push([`link-${slug}-${mode}.svg`, await renderLinkCard(l, i, palette)]);
    }

    outputs.push([`footer-${mode}.svg`, await renderFooter(palette)]);
  }

  for (const [fileName, content] of outputs) {
    await fs.writeFile(path.join(CARDS_DIR, fileName), content, 'utf8');
  }

  const readme = buildReadme(config);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${outputs.length} SVG cards to profile/cards/ (${isSampleData ? 'sample data' : 'live GitHub data'}) and updated README.md.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
