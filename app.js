const picker = document.getElementById('picker');
const statusLine = document.getElementById('status');
const list = document.getElementById('photos');

// EXIF sits at the start of a JPEG, so the full image is never loaded.
const HEAD_BYTES = 256 * 1024;
const ROTATION = { 3: 180, 6: 90, 8: 270 };

let thumbUrls = [];

picker.addEventListener('change', async () => {
  const files = [...picker.files];
  if (!files.length) return;
  picker.disabled = true;

  const photos = [];
  for (const file of files) {
    statusLine.textContent = `Reading ${photos.length + 1} of ${files.length}…`;
    photos.push(await readPhoto(file));
  }
  photos.sort(byTime);
  render(photos);

  picker.value = ''; // so choosing the same photos again still counts as a change
  picker.disabled = false;
});

async function readPhoto(file) {
  try {
    const head = await file.slice(0, HEAD_BYTES).arrayBuffer();
    return { name: file.name, ...parseExif(head) };
  } catch {
    return { name: file.name, failed: true };
  }
}

// Earliest first; photos with no time go last; ties follow the file name.
function byTime(a, b) {
  if (!a.time !== !b.time) return a.time ? -1 : 1;
  if (a.time && a.time !== b.time) return a.time < b.time ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}

function render(photos) {
  thumbUrls.forEach((url) => URL.revokeObjectURL(url));
  thumbUrls = [];
  list.replaceChildren(...photos.map(renderPhoto));

  const count = (test) => photos.filter(test).length;
  statusLine.textContent = `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}: ` +
    `${count((p) => p.time)} with a time, ${count((p) => p.gps)} with a location.`;
}

function renderPhoto(photo) {
  const item = document.createElement('li');
  const details = element('div', 'details');
  if (photo.failed) {
    details.append(element('div', 'missing', 'Could not read this file'));
  } else {
    const time = photo.time && [photo.time, photo.offset && `(UTC${photo.offset})`].filter(Boolean).join(' ');
    const place = photo.gps && `${photo.gps.lat.toFixed(5)}, ${photo.gps.lon.toFixed(5)}`;
    details.append(
      element('div', time ? 'time' : 'missing', time || 'No time'),
      element('div', place ? 'place' : 'missing', place || 'No location'),
    );
  }
  details.append(element('div', 'name', photo.name));
  item.append(renderThumb(photo), details);
  return item;
}

// Uses the small preview inside the JPEG: decoding many full-size photos can crash Safari.
function renderThumb(photo) {
  const box = element('div', 'thumb');
  if (!photo.thumbnail) {
    box.append(element('span', 'missing', 'No preview'));
    return box;
  }
  const img = document.createElement('img');
  img.src = URL.createObjectURL(new Blob([photo.thumbnail], { type: 'image/jpeg' }));
  img.alt = '';
  img.style.transform = `rotate(${ROTATION[photo.orientation] || 0}deg)`;
  thumbUrls.push(img.src);
  box.append(img);
  return box;
}

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
