// The map above the photo list. showOnMap(photos) draws numbered pins, where
// each number is the photo's place in the list.

const mapBox = document.getElementById('map');
const mapNote = document.getElementById('map-note');
let map = null;
let pins = null;

function showOnMap(photos, onPinTap) {
  const located = photos.filter((photo) => photo.gps);
  mapBox.hidden = !located.length;
  mapNote.hidden = true;
  if (!located.length) return;

  if (!map) createMap(); // needs the box visible, to measure it
  map.invalidateSize();
  pins.clearLayers();

  const route = located.filter((photo) => photo.time).map(position);
  L.polyline(route, { color: '#1f5f4a', weight: 3, opacity: 0.6, interactive: false }).addTo(pins);

  for (const group of groupByPlace(located)) {
    const numbers = group.map((photo) => photo.number);
    // Many photos in one spot share a pin: "4 +2" is photo 4 and two more.
    const label = numbers.length > 1 ? `${numbers[0]} +${numbers.length - 1}` : `${numbers[0]}`;
    L.marker(position(group[0]), {
      icon: L.divIcon({ className: 'pin', html: `<span>${label}</span>`, iconSize: [44, 44] }),
      title: `Photo ${numbers.join(', ')}`,
    }).on('click', () => onPinTap(group)).addTo(pins);
  }
  map.fitBounds(L.latLngBounds(located.map(position)), { padding: [40, 40], maxZoom: 16, animate: false });
}

function centreMapOn(photo) {
  map.setView(position(photo), Math.max(map.getZoom(), 17));
}

function createMap() {
  map = L.map(mapBox);
  pins = L.layerGroup().addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  })
    .on('tileerror', () => { mapNote.hidden = false; })
    .on('tileload', () => { mapNote.hidden = true; })
    .addTo(map);
}

// With the keyboard up, a map held at the top would hide the note being typed,
// so it scrolls away with the page instead. It is held again only once it is back
// in view, or when asked for: jumping back at once would cover the next tap.
function pinMap() {
  mapBox.classList.remove('unpinned');
}
function pinMapIfInView() {
  const typing = document.activeElement?.classList.contains('note');
  if (!typing && mapBox.getBoundingClientRect().top >= 0) pinMap();
}
document.addEventListener('focusin', (event) => {
  if (event.target.classList.contains('note')) mapBox.classList.add('unpinned');
});
document.addEventListener('scroll', pinMapIfInView, { passive: true });

function position(photo) {
  return [photo.gps.lat, photo.gps.lon];
}

// Groups photos whose locations match to about a metre, keeping time order.
function groupByPlace(photos) {
  const groups = new Map();
  for (const photo of photos) {
    const key = position(photo).map((n) => n.toFixed(5)).join();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(photo);
  }
  return [...groups.values()];
}
