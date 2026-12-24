// Reads the few EXIF fields the journal needs from a JPEG or HEIC file.
// readExif(File) -> { time, subsec, offset, gps, camera }
// Anything missing or malformed is null. It throws only if the file can't be read.
//   time: "YYYY-MM-DD HH:MM:SS" as the camera's clock showed it
//   subsec: digits after the second, which tell burst shots apart
//   gps:  { lat, lon } in decimal degrees


// Both formats describe themselves near the start, so the whole file isn't needed.
const HEAD_BYTES = 256 * 1024;

async function readExif(file) {
  const head = new DataView(await file.slice(0, HEAD_BYTES).arrayBuffer());
  const attempt = (fn) => { try { return fn() ?? null; } catch { return null; } };

  const place = attempt(() => findHeicExif(head));
  if (!place) return parseTiff(attempt(() => findTiff(head)));
  const block = new DataView(await file.slice(place.start, place.start + place.length).arrayBuffer());
  // The block opens with the distance from there to the TIFF data.
  return parseTiff(attempt(() => new DataView(block.buffer, 4 + block.getUint32(0))));
}

function parseTiff(tiff) {
  const result = { time: null, subsec: null, offset: null, gps: null, camera: null };
  const attempt = (fn) => { try { return fn() ?? null; } catch { return null; } };

  if (!tiff) return result;

  const little = tiff.getUint16(0) === 0x4949;
  const main = attempt(() => readIfd(tiff, tiff.getUint32(4, little), little));
  if (!main) return result;
  const exif = attempt(() => readIfd(tiff, main.get(0x8769)[0], little));
  const gps = attempt(() => readIfd(tiff, main.get(0x8825)[0], little));

  // DateTimeOriginal, then DateTimeDigitized. Not DateTime: editing changes it.
  result.time = attempt(() => toTime(exif.get(0x9003))) ||
                attempt(() => toTime(exif.get(0x9004)));
  result.subsec = attempt(() => exif.get(0x9291).match(/^\d+/)[0]);
  result.offset = attempt(() => exif.get(0x9011).match(/^[+-]\d\d:\d\d/)[0]);
  result.gps = attempt(() => toGps(gps));
  result.camera = attempt(() => main.get(0x0110).trim());
  return result;
}

// Walks the JPEG segments to the EXIF block and returns a view of its TIFF data.
function findTiff(view) {
  if (view.getUint16(0) !== 0xffd8) return null;
  let pos = 2;
  while (pos + 4 <= view.byteLength) {
    if (view.getUint8(pos) !== 0xff) return null;
    const marker = view.getUint8(pos + 1);
    if (marker === 0xff) { pos++; continue; }                // padding
    if (marker === 0xda || marker === 0xd9) return null;     // image data: no EXIF
    const length = view.getUint16(pos + 2);
    if (marker === 0xe1 && view.getUint32(pos + 4) === 0x45786966) { // "Exif"
      const start = pos + 10;
      const end = Math.min(pos + 2 + length, view.byteLength);
      return new DataView(view.buffer, start, end - start);
    }
    pos += 2 + length;
  }
  return null;
}

// Finds the EXIF block of a HEIC file: { start, length } in the file, or null.
// "iinf" lists the file's items and "iloc" says where each one is.
function findHeicExif(view) {
  if (boxType(view, 4) !== 'ftyp') return null;
  const meta = findBox(view, 0, view.byteLength, 'meta');
  const inside = (type) => findBox(view, meta.start + 4, meta.end, type);

  const iinf = inside('iinf');
  let pos = iinf.start + (view.getUint8(iinf.start) === 0 ? 6 : 8);
  let id = null;
  while (id === null && pos < iinf.end) {
    const version = view.getUint8(pos + 8);
    const wide = version === 3; // 4-byte item numbers instead of 2
    if (version >= 2 && boxType(view, pos + (wide ? 18 : 16)) === 'Exif') {
      id = wide ? view.getUint32(pos + 12) : view.getUint16(pos + 12);
    }
    pos += view.getUint32(pos) || Infinity;
  }
  if (id === null) return null;

  const iloc = inside('iloc');
  const version = view.getUint8(iloc.start);
  pos = iloc.start + 4;
  const read = (size) => { // a big-endian number of 0, 2, 4 or 8 bytes
    let value = 0;
    for (let i = 0; i < size; i++) value = value * 256 + view.getUint8(pos++);
    return value;
  };
  const sizes = read(2);
  const [offsetSize, lengthSize, baseSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15];
  const indexSize = version ? sizes & 15 : 0;
  const count = read(version < 2 ? 2 : 4);
  for (let i = 0; i < count; i++) {
    const item = read(version < 2 ? 2 : 4);
    const method = version ? read(2) & 15 : 0;
    read(2); // which file the data is in: always this one
    const base = read(baseSize);
    const extents = read(2);
    for (let j = 0; j < extents; j++) {
      read(indexSize);
      const start = base + read(offsetSize);
      const length = read(lengthSize);
      if (item === id) return method === 0 ? { start, length } : null;
    }
  }
  return null;
}

function boxType(view, pos) {
  return String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(pos + i)));
}

// Looks through the boxes between two positions; returns where its content is.
function findBox(view, pos, end, type) {
  while (pos + 8 <= end) {
    const size = view.getUint32(pos);
    if (boxType(view, pos + 4) === type) return { start: pos + 8, end: Math.min(pos + size, end) };
    if (size < 8) return null;
    pos += size;
  }
  return null;
}

// Returns a Map of tag -> string or number[].
function readIfd(view, offset, little) {
  if (!offset) return null;
  const sizes = { 2: 1, 3: 2, 4: 4, 5: 8 }; // ASCII, SHORT, LONG, RATIONAL
  const tags = new Map();
  const count = view.getUint16(offset, little);
  for (let i = 0; i < count; i++) {
    const entry = offset + 2 + i * 12;
    const type = view.getUint16(entry + 2, little);
    const n = view.getUint32(entry + 4, little);
    const size = sizes[type];
    if (!size) continue;
    const at = n * size <= 4 ? entry + 8 : view.getUint32(entry + 8, little);
    if (at + n * size > view.byteLength) continue; // damaged tag: skip only this one
    const values = [];
    for (let j = 0; j < n; j++) {
      const p = at + j * size;
      if (type === 2) values.push(view.getUint8(p));
      else if (type === 3) values.push(view.getUint16(p, little));
      else if (type === 4) values.push(view.getUint32(p, little));
      else values.push(view.getUint32(p, little) / view.getUint32(p + 4, little));
    }
    tags.set(view.getUint16(entry, little),
      type === 2 ? values.map((c) => String.fromCharCode(c)).join('').split('\0')[0] : values);
  }
  return tags;
}

function toTime(text) {
  const m = text.match(/^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)/);
  return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}` : null;
}

function toGps(tags) {
  // Some cameras write 0/0 for unused minutes or seconds; degrees must be real.
  const degrees = ([d, m = 0, s = 0]) => d + (m || 0) / 60 + (s || 0) / 3600;
  const latRef = tags.get(1)[0];
  const lonRef = tags.get(3)[0];
  if (!'NS'.includes(latRef) || !'EW'.includes(lonRef)) return null;
  const lat = degrees(tags.get(2)) * (latRef === 'S' ? -1 : 1);
  const lon = degrees(tags.get(4)) * (lonRef === 'W' ? -1 : 1);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null; // also catches NaN
  if (lat === 0 && lon === 0) return null; // what "no fix" looks like
  return { lat, lon };
}
