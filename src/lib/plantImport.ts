export type ImportedPlant = {
  name: string;
  color: string;
  bloomHalfMonths: number[];
  heightCm: number;
  diameterCm: number;
};

const MONTHS: Record<string, number> = {
  jan: 0, januar: 0, january: 0,
  feb: 1, februar: 1, february: 1,
  'mär': 2, mar: 2, maerz: 2, march: 2,
  apr: 3, april: 3,
  mai: 4, may: 4,
  jun: 5, juni: 5, june: 5,
  jul: 6, juli: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  okt: 9, oct: 9, oktober: 9, october: 9,
  nov: 10, november: 10,
  dez: 11, dec: 11, dezember: 11, december: 11,
};

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[()]/g, '')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

function normalizeHeader(value: string): string {
  const k = normalizeKey(value);
  if (k === 'name' || k === 'pflanze' || k === 'pflanzenname') return 'name';
  if (k === 'bluemonate' || k === 'bluehmonate' || k === 'bluetezeit' || k === 'bluehtezeit' || k === 'bloom' || k === 'bloom_months') return 'bloom';
  if (k === 'farbe' || k === 'color' || k === 'colour') return 'colorName';
  if (k === 'hoehe_cm' || k === 'hoehe' || k === 'height_cm' || k === 'height') return 'height';
  if (k === 'farbe_hex' || k === 'hex' || k === 'color_hex' || k === 'colour_hex') return 'hex';
  if (k === 'licht' || k === 'light') return 'ignore';
  if (k === 'feuchtigkeit' || k === 'moisture' || k === 'water') return 'ignore';
  return k;
}

function parseMonthToken(token: string): number | null {
  const t = token.trim().toLowerCase().replace(/\.$/, '').replace(/ä/g, 'ae');
  if (!t) return null;
  if (MONTHS[t] !== undefined) return MONTHS[t];
  const short = t.slice(0, 3);
  if (MONTHS[short] !== undefined) return MONTHS[short];
  for (const [key, val] of Object.entries(MONTHS)) {
    if (t.startsWith(key) || key.startsWith(t)) return val;
  }
  return null;
}

export function parseBloomMonths(value: string): number[] {
  if (!value || !value.trim()) return [];
  const parts = value
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const months = new Set<number>();
  for (const part of parts) {
    const range = part.split(/\s*(?:-|–|—|bis)\s*/i).map((s) => s.trim()).filter(Boolean);
    if (range.length === 0) continue;
    const start = parseMonthToken(range[0]);
    if (start === null) continue;
    const end = range.length > 1 ? parseMonthToken(range[range.length - 1]) : start;
    if (end === null) {
      months.add(start);
      continue;
    }
    let cur = start;
    for (let i = 0; i < 12; i++) {
      months.add(cur);
      if (cur === end) break;
      cur = (cur + 1) % 12;
    }
  }
  const halfMonths: number[] = [];
  for (const m of [...months].sort((a, b) => a - b)) {
    halfMonths.push(m * 2, m * 2 + 1);
  }
  return halfMonths;
}

export function parseHeightCm(value: string): number | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim().replace(',', '.');
  if (!s) return null;
  const nums = s.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return null;
  const values = nums.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (values.length === 0) return null;
  const mid = values.length === 1 ? values[0] : (values[0] + values[values.length - 1]) / 2;
  return Math.round(mid * 10) / 10;
}

function parseHexColors(value: string): string[] {
  if (!value) return [];
  const matches = String(value).match(/#[0-9a-fA-F]{3,8}/g);
  if (!matches) return [];
  return matches.map((h) => {
    if (h.length === 4) {
      return '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    }
    return h.slice(0, 7).toUpperCase();
  });
}

function splitColorNames(value: string, count: number): string[] {
  if (!value || count <= 1) return [value?.trim() ?? ''];
  const parts = value.split(/\s*[-/|]\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === count) return parts;
  return Array.from({ length: count }, () => value.trim());
}

function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  const candidates = [';', '\t', ','];
  let best = ',';
  let bestCount = -1;
  for (const c of candidates) {
    const count = first.split(c).length;
    if (count > bestCount) {
      bestCount = count;
      best = c;
    }
  }
  return best;
}

export function parseCsv(text: string): string[][] {
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        if (row.some((c) => c.trim() !== '')) rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  const readPromise = (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
  })();
  await writer.write(data as unknown as BufferSource);
  await writer.close();
  await readPromise;
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { out.set(c, offset); offset += c.length; }
  return out;
}

async function unzip(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Invalid xlsx file');
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOff = view.getUint32(eocd + 16, true);
  const entries: { name: string; method: number; compSize: number; localOff: number }[] = [];
  let p = cdOff;
  while (p < cdOff + cdSize) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOff = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + nameLen));
    entries.push({ name, method, compSize, localOff });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const files = new Map<string, string>();
  for (const e of entries) {
    const lh = e.localOff;
    if (view.getUint32(lh, true) !== 0x04034b50) continue;
    const nameLen = view.getUint16(lh + 26, true);
    const extraLen = view.getUint16(lh + 28, true);
    const dataStart = lh + 30 + nameLen + extraLen;
    const comp = bytes.slice(dataStart, dataStart + e.compSize);
    let data: Uint8Array;
    if (e.method === 0) data = comp;
    else if (e.method === 8) data = await inflateRaw(comp);
    else continue;
    files.set(e.name, new TextDecoder().decode(data));
  }
  return files;
}

function getAttr(attrs: string, name: string): string {
  const m = attrs.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? m[1] : '';
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function colIndex(ref: string): number {
  const m = ref.match(/[A-Z]+/i);
  if (!m) return 0;
  let n = 0;
  for (const ch of m[0].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siRe = /<si>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml))) {
    const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let t: RegExpExecArray | null;
    let s = '';
    while ((t = tRe.exec(m[1]))) s += decodeXml(t[1]);
    out.push(s);
  }
  return out;
}

function parseSheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(xml))) {
    const row: string[] = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^/]*)\/>/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rm[1]))) {
      const attrs = cm[1] || cm[3] || '';
      const body = cm[2] || '';
      const ref = getAttr(attrs, 'r');
      const type = getAttr(attrs, 't');
      const v = body.match(/<v>([\s\S]*?)<\/v>/);
      const is = body.match(/<is>[\s\S]*?<t(?:\s[^>]*)?>([\s\S]*?)<\/t>[\s\S]*?<\/is>/);
      let val = '';
      if (type === 'inlineStr' && is) val = decodeXml(is[1]);
      else if (v) {
        val = decodeXml(v[1]);
        if (type === 's') val = shared[Number(val)] ?? val;
        else if (type === 'b') val = val === '1' ? 'TRUE' : 'FALSE';
      } else if (is) {
        val = decodeXml(is[1]);
      }
      row[colIndex(ref)] = val;
    }
    if (row.some((c) => (c ?? '').trim() !== '')) rows.push(row.map((c) => c ?? ''));
  }
  return rows;
}

export async function parseXlsx(buffer: ArrayBuffer): Promise<string[][][]> {
  const files = await unzip(buffer);
  const shared = parseSharedStrings(files.get('xl/sharedStrings.xml') ?? '');
  const sheets = [...files.keys()]
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/(\d+)/)?.[1] ?? 0);
      const nb = Number(b.match(/(\d+)/)?.[1] ?? 0);
      return na - nb;
    });
  return sheets.map((name) => parseSheetRows(files.get(name) ?? '', shared));
}

function rowsToObjects(rows: string[][]): Record<string, string>[] {
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => normalizeHeader(String(h ?? '')));
  const out: Record<string, string>[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key || key === 'ignore') continue;
      obj[key] = String(row[c] ?? '').trim();
    }
    out.push(obj);
  }
  return out;
}

export function mapRowsToPlants(rows: Record<string, string>[]): ImportedPlant[] {
  const plants: ImportedPlant[] = [];
  for (const row of rows) {
    const name = (row.name ?? '').trim();
    if (!name) continue;
    const heightCm = parseHeightCm(row.height ?? '') ?? 30;
    const diameterCm = heightCm;
    const bloomHalfMonths = parseBloomMonths(row.bloom ?? '');
    const hexes = parseHexColors(row.hex ?? '');
    const colorNames = splitColorNames(row.colorName ?? '', hexes.length || 1);

    if (hexes.length <= 1) {
      plants.push({
        name,
        color: hexes[0] ?? '#6fae5a',
        bloomHalfMonths,
        heightCm,
        diameterCm,
      });
      continue;
    }

    for (let i = 0; i < hexes.length; i++) {
      const colorName = colorNames[i] ?? '';
      plants.push({
        name: colorName ? `${name} (${colorName})` : `${name} (${i + 1})`,
        color: hexes[i],
        bloomHalfMonths,
        heightCm,
        diameterCm,
      });
    }
  }
  return plants;
}

function normalizePlantName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizePlantColor(value: string): string {
  return value.trim().toUpperCase();
}

export function isDuplicateImportedPlant(
  imported: ImportedPlant,
  existing: { name: string; color: string },
): boolean {
  return (
    normalizePlantName(imported.name) === normalizePlantName(existing.name) &&
    normalizePlantColor(imported.color) === normalizePlantColor(existing.color)
  );
}

export async function parsePlantImportFile(file: File): Promise<ImportedPlant[]> {
  const lower = file.name.toLowerCase();
  let tables: string[][][];
  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
    tables = await parseXlsx(await file.arrayBuffer());
  } else {
    const text = await file.text();
    tables = [parseCsv(text)];
  }
  const plants: ImportedPlant[] = [];
  for (const rows of tables) {
    plants.push(...mapRowsToPlants(rowsToObjects(rows)));
  }
  return plants;
}
