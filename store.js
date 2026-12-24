// Notes and ratings, kept in this browser's storage: one entry per photo.
// An entry also holds the photo's name, time, place and camera, so that an export can
// list it without the photo. The photo itself is never stored.

const STORE_PREFIX = 'field-journal:'; // other sites on the same github.io address share this storage

// Finds the same photo again on a later pick. The capture time is the most
// dependable mark; the file name helps only when the time isn't precise.
function photoKey(photo) {
  if (!photo.time) return `${STORE_PREFIX}${photo.name}|${photo.file.size}`;
  return `${STORE_PREFIX}${photo.time}|${photo.camera || ''}|${photo.subsec || photo.name}`;
}

function loadEntry(key) {
  try {
    const { note, rating } = JSON.parse(localStorage.getItem(key));
    return { note: note || '', rating: rating || null };
  } catch {
    return { note: '', rating: null }; // nothing saved yet
  }
}

// Whether there is anything to keep for a photo.
function isMarked({ note, rating }) {
  return Boolean(note.trim() || rating);
}

// Returns false if the browser refused to save.
function saveEntry(photo) {
  const { name, time, subsec, offset, camera, note, rating } = photo;
  try {
    if (isMarked(photo)) {
      // iPadOS can hand over a copy without its location: keep the one saved before.
      const gps = photo.gps || JSON.parse(localStorage.getItem(photo.key))?.gps || null;
      localStorage.setItem(photo.key, JSON.stringify({ name, time, subsec, offset, gps, camera, note, rating }));
    } else {
      localStorage.removeItem(photo.key);
    }
    return true;
  } catch {
    return false;
  }
}

function allEntries() {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(STORE_PREFIX))
      .map((key) => JSON.parse(localStorage.getItem(key)));
  } catch {
    return [];
  }
}
