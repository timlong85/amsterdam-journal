// The export button: saves every note and rating on this device as one CSV
// file, including those for photos that aren't picked right now.

const exportButton = document.getElementById('export');

exportButton.addEventListener('click', () => {
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0')).join('-');
  // The leading mark tells spreadsheet apps the text is UTF-8, so accents survive.
  const url = URL.createObjectURL(new Blob(['\ufeff', toCsv(allEntries())], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `field-journal-${today}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // Safari may ask before it downloads
});

function updateExportButton() {
  const count = allEntries().length;
  exportButton.hidden = !count;
  exportButton.textContent = `Export ${count} saved ${count === 1 ? 'entry' : 'entries'}`;
}

function toCsv(entries) {
  const rows = sortByMoment(entries).map(({ name, time, offset, gps, note, rating }) => {
    const [date, clock] = time ? time.split(' ') : [];
    return [date, clock, offset, gps?.lat.toFixed(6), gps?.lon.toFixed(6), rating, note, name];
  });
  return [['date', 'time', 'utc_offset', 'latitude', 'longitude', 'rating', 'note', 'photo'], ...rows]
    .map((row) => row.map(csvCell).join(',') + '\r\n').join('');
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

updateExportButton();
