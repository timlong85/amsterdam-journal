const picker = document.getElementById('picker');
const statusLine = document.getElementById('status');
const list = document.getElementById('photos');
const saveNote = document.getElementById('save-note');
const zoneNote = document.getElementById('zone-note');

const PREVIEW_PIXELS = 320; // longest side

let previewUrls = [];
let currentPick = 0;

// Clear the last choice on tap, so choosing the same photos again counts as a change.
picker.addEventListener('click', () => { picker.value = ''; });

picker.addEventListener('change', async () => {
  const files = [...picker.files];
  if (!files.length) return;
  picker.disabled = true;

  const photos = [];
  for (const file of files) {
    statusLine.textContent = `Reading ${photos.length + 1} of ${files.length}…`;
    photos.push(await readPhoto(file));
  }
  sortByMoment(photos);
  photos.forEach((photo, i) => { photo.number = i + 1; });
  photos.filter((photo) => !photo.failed).forEach((photo) => {
    photo.key = photoKey(photo);
    Object.assign(photo, loadEntry(photo.key));
    if (isMarked(photo)) saveEntry(photo); // adds details that older versions didn't keep
  });
  render(photos);
  showOnMap(photos, highlight);
  picker.disabled = false;
  addPreviews(photos);
});

async function readPhoto(file) {
  try {
    return { file, name: file.name, ...await readExif(file) };
  } catch {
    return { file, name: file.name, failed: true };
  }
}

// Earliest first, by the actual moment, so cameras set to different time zones
// still fall in order. No time goes last; ties follow the file name.
function sortByMoment(photos) {
  // A photo that doesn't say its time zone is taken to share the others'.
  const usual = photos.find((photo) => photo.time && photo.offset)?.offset || '+00:00';
  const moment = ({ time, subsec, offset }) => {
    if (!time) return Infinity;
    const fraction = `${subsec || ''}000`.slice(0, 3);
    return Date.parse(`${time.replace(' ', 'T')}.${fraction}${offset || usual}`) || Infinity;
  };
  const moments = new Map(photos.map((photo) => [photo, moment(photo)]));
  return photos.sort((a, b) => {
    const [x, y] = [moments.get(a), moments.get(b)];
    if (x !== y) return x < y ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true });
  });
}

// Says so when the photos' clocks were on different time zones.
function showZones(photos) {
  const zones = new Map();
  photos.filter((photo) => photo.time && photo.offset).forEach((photo) => {
    if (!zones.has(photo.offset)) zones.set(photo.offset, new Set());
    zones.get(photo.offset).add(cameraName(photo.camera) || 'unknown camera');
  });
  const summary = [...zones].map(([offset, cameras]) => `UTC${offset} (${[...cameras].join(', ')})`);
  zoneNote.hidden = zones.size < 2;
  zoneNote.textContent = `These photos use different time zones: ${summary.join(' and ')}. ` +
    'They are in the order they were taken, but each shows its own camera\u2019s time.';
}

function cameraName(model) {
  if (/^NIKON Z ?5$/i.test(model)) return 'Z5';
  if (/^iPhone/.test(model)) return 'iPhone';
  return model;
}

function render(photos) {
  previewUrls.forEach((url) => URL.revokeObjectURL(url));
  previewUrls = [];
  list.replaceChildren(...photos.map((photo) => renderPhoto(photo, photos)));

  showZones(photos);
  const count = (test) => photos.filter(test).length;
  statusLine.textContent = `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}: ` +
    `${count((p) => p.time)} with a time, ${count((p) => p.gps)} with a location.`;
}

function renderPhoto(photo, photos) {
  const item = document.createElement('li');
  const details = element('div', 'details');
  if (photo.failed) {
    details.append(element('div', 'missing', 'Could not read this file'));
  } else {
    const time = photo.time && [photo.time, photo.offset && `(UTC${photo.offset})`].filter(Boolean).join(' ');
    details.append(
      element('div', time ? 'time' : 'missing', time || 'No time'),
      photo.gps ? renderPlace(photo) : element('div', 'missing', 'No location'),
    );
  }
  details.append(element('div', 'name', [`${photo.number}. ${photo.name}`, cameraName(photo.camera)].filter(Boolean).join(' · ')));
  if (!photo.failed) details.append(renderJournal(photo, photos));
  photo.thumb = element('div', 'thumb');
  item.append(photo.thumb, details);
  photo.item = item;
  return item;
}

// The note field and thumbs. Every change is saved at once.
function renderJournal(photo, photos) {
  const row = element('div', 'journal');

  const note = document.createElement('input');
  note.type = 'text';
  note.className = 'note';
  note.placeholder = 'Add a note';
  note.setAttribute('aria-label', `Note for photo ${photo.number}`);
  note.enterKeyHint = 'done';
  note.addEventListener('input', () => change({ note: note.value }));
  note.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) note.blur(); // closes the keyboard
  });

  const thumbs = [['up', '👍', 'Thumbs up'], ['down', '👎', 'Thumbs down']].map(([rating, icon, label]) => {
    const button = element('button', 'rate', icon);
    button.type = 'button';
    button.setAttribute('aria-label', `${label} for photo ${photo.number}`);
    // Tapping the chosen thumb again clears it.
    button.addEventListener('click', () => change({ rating: photo.rating === rating ? null : rating }));
    return { rating, button };
  });

  function change(values) {
    // Copies of one photo share an entry, so keep them all in step.
    photos.filter((other) => other.key === photo.key).forEach((other) => {
      Object.assign(other, values);
      other.showEntry();
    });
    saveNote.hidden = saveEntry(photo);
    updateExportButton();
  }

  photo.showEntry = () => {
    if (note.value !== photo.note) note.value = photo.note;
    thumbs.forEach(({ rating, button }) => button.setAttribute('aria-pressed', photo.rating === rating));
  };
  photo.showEntry();
  row.append(note, ...thumbs.map(({ button }) => button));
  return row;
}

// The coordinates, as a button that finds the photo's pin.
function renderPlace(photo) {
  const button = element('button', 'place', `${photo.gps.lat.toFixed(5)}, ${photo.gps.lon.toFixed(5)}`);
  button.type = 'button';
  button.addEventListener('click', () => {
    highlight([photo], false);
    centreMapOn(photo);
  });
  return button;
}

// Marks photos in the list and, for a tapped pin, scrolls to the first of them.
function highlight(photos, scroll = true) {
  pinMap();
  list.querySelectorAll('.selected').forEach((item) => item.classList.remove('selected'));
  photos.forEach((photo) => photo.item.classList.add('selected'));
  if (scroll) photos[0].item.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Fills in previews one at a time: decoding many full-size photos at once can crash Safari.
async function addPreviews(photos) {
  const pick = ++currentPick;
  for (const photo of photos) {
    const preview = await makePreview(photo.file).catch(() => null);
    if (pick !== currentPick) return; // other photos were chosen meanwhile
    if (!preview) {
      photo.thumb.append(element('span', 'missing', 'No preview'));
      continue;
    }
    const img = document.createElement('img');
    img.src = URL.createObjectURL(preview);
    img.alt = '';
    previewUrls.push(img.src);
    photo.thumb.append(img);
  }
}

// Returns a small JPEG copy of a photo. The browser turns it upright.
async function makePreview(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const scale = Math.min(1, PREVIEW_PIXELS / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
