export interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseHexColor(value: string): RgbColor | null {
  const match = value.trim().match(/^#([0-9a-f]{3,8})$/i);
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (hex.length !== 6 && hex.length !== 8) return null;
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
    a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
  };
}

export function rgbToHex({ r, g, b, a }: RgbColor): string {
  const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  const base = `#${hex(r)}${hex(g)}${hex(b)}`;
  return a < 1 ? `${base}${hex(a * 255)}` : base;
}

export function relativeLuminance(color: RgbColor): number {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

export function contrastRatio(a: string, b: string): number | null {
  const ca = parseHexColor(a);
  const cb = parseHexColor(b);
  if (!ca || !cb) return null;
  const la = relativeLuminance(ca);
  const lb = relativeLuminance(cb);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function rgbToHsl(color: RgbColor): { h: number; s: number; l: number } {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case r:
      h = (g - b) / d + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / d + 2;
      break;
    default:
      h = (r - g) / d + 4;
  }
  return { h: h * 60, s, l };
}

export function isNeutralColor(value: string): boolean {
  const rgb = parseHexColor(value);
  if (!rgb) return false;
  const { s, l } = rgbToHsl(rgb);
  return s < 0.1 || l < 0.04 || l > 0.97;
}

export function isVeryLight(value: string): boolean {
  const rgb = parseHexColor(value);
  if (!rgb) return false;
  return relativeLuminance(rgb) > 0.82;
}

export function colorName(value: string): string {
  const rgb = parseHexColor(value);
  if (!rgb) return value;
  const { h, s, l } = rgbToHsl(rgb);
  if (s < 0.08) {
    if (l < 0.08) return "near-black";
    if (l < 0.25) return "charcoal";
    if (l < 0.55) return "grey";
    if (l < 0.85) return "silver";
    return "near-white";
  }
  const hueNames: [number, string][] = [
    [15, "red"],
    [40, "orange"],
    [65, "yellow"],
    [160, "green"],
    [200, "teal"],
    [250, "blue"],
    [290, "purple"],
    [330, "pink"],
    [360, "red"],
  ];
  const name = hueNames.find(([max]) => h <= max)?.[1] ?? "colour";
  return `${l < 0.35 ? "dark " : l > 0.72 ? "light " : ""}${name}`;
}

export function hexWithAlpha(value: string): string {
  const rgb = parseHexColor(value);
  if (!rgb) return value;
  return rgbToHex(rgb);
}
