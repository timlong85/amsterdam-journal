// Notes and ratings, kept in this browser's storage: one entry per photo.
// An entry also holds the photo's name, time and place, so that an export can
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

// Returns false if the browser refused to save.
function saveEntry(photo) {
  const { name, time, offset, gps, note, rating } = photo;
  try {
    if (note.trim() || rating) {
      localStorage.setItem(photo.key, JSON.stringify({ name, time, offset, gps, note, rating }));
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
