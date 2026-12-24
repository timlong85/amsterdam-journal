# Photo field journal
A web app used on an iPad (Safari) during a short trip.

## Done means
1. Pick a day's JPEGs from Photo Library.
2. Read time and GPS from each; show pins on a map in time order.
3. Add a line of notes to each photo.
4. Thumbs up/down on each.
5. Notes and ratings persist on the device, with an export button.

## Constraints
- Static site, no server, no accounts, no build step.
- Photos never leave the device. Never commit photos, location or personal data.
- Handle photos with no GPS gracefully.
- Small steps; after each, tell me how to test it on the iPad.

## Now (before the trip)
- Accept iPhone photos too, including HEIC if the picker
  passes it through. Record the source camera (Z5 or iPhone)
  automatically; it's for my eyes only.
- Per photo: Share setting (private / family / everyone),
  separate from thumbs up/down.
- Per photo: Activity name (e.g. "Architecture tour"),
  used to group photos into a "moment".
- Export must keep filename, time, GPS, camera, notes,
  rating, Share and Activity.

## Later (travelogue, after the trip)
- One U-shaped canal per day, bridges marking time of day,
  markers colored by type (sights, meals, events).
- A marker opens a moment: one lead photo plus 2-3 more
  and a short note. A day out of town gets a dashed canal.
- Separate real map view. Private hosting with a login;
  no trip photos in the public repo.

## Later (not now)
A critic that learns my taste from the ratings.
