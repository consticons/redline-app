// What every place to keep things can do. Both stores, the browser and the
// account, pass the same tests (app/storage/suite.mjs).
//
//   get(id) -> text or undefined         put(id, text, title)   takes the place of what was there
//   remove(id)  fine if there is nothing  list(start) -> [{ id, title, at }], the newest first
//   picture(id) -> Blob or undefined      putPicture(id, blob)   removePicture(id)
//
// Texts and pictures have separate shelves: removing one leaves the other.
// The account only takes a picture for an id that has a text already.
// A store that cannot be used rejects, the app goes on without saving then.
export class FullError extends Error { name = 'FullError'; } // no more room for this
export class LargeError extends Error { name = 'LargeError'; } // this one alone is too large
