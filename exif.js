// Reads the few EXIF fields the journal needs from the start of a JPEG.
// parseExif(ArrayBuffer) -> { time, offset, gps, orientation, thumbnail }
// Anything missing or malformed is null; it never throws.
//   time: "YYYY-MM-DD HH:MM:SS" as the camera's clock showed it
//   gps:  { lat, lon } in decimal degrees

function parseExif(buffer) {
  const result = { time: null, offset: null, gps: null, orientation: null, thumbnail: null };
  const attempt = (fn) => { try { return fn() ?? null; } catch { return null; } };

  const tiff = attempt(() => findTiff(new DataView(buffer)));
  if (!tiff) return result;

  const little = tiff.getUint16(0) === 0x4949;
  const main = attempt(() => readIfd(tiff, tiff.getUint32(4, little), little));
  if (!main) return result;
  const exif = attempt(() => readIfd(tiff, main.tags.get(0x8769)[0], little));
  const gps = attempt(() => readIfd(tiff, main.tags.get(0x8825)[0], little));

  // DateTimeOriginal, then DateTimeDigitized. Not DateTime: editing changes it.
  result.time = attempt(() => toTime(exif.tags.get(0x9003))) ||
                attempt(() => toTime(exif.tags.get(0x9004)));
  result.offset = attempt(() => exif.tags.get(0x9011).match(/^[+-]\d\d:\d\d/)[0]);
  result.gps = attempt(() => toGps(gps.tags));
  result.orientation = attempt(() => main.tags.get(0x0112)[0]);
  result.thumbnail = attempt(() => {
    const { tags } = readIfd(tiff, main.next, little);
    const start = tags.get(0x0201)[0];
    const bytes = new Uint8Array(tiff.buffer, tiff.byteOffset + start, tags.get(0x0202)[0]);
    return bytes[0] === 0xff && bytes[1] === 0xd8 ? bytes.slice() : null;
  });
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

// Returns { tags: Map(tag -> string or number[]), next: offset of the next IFD }.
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
  const nextAt = offset + 2 + count * 12;
  const next = nextAt + 4 <= view.byteLength ? view.getUint32(nextAt, little) : 0;
  return { tags, next };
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
