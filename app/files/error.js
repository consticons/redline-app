// Why a file could not be read. message can be shown as it is.
// draw: true if it makes sense to build the plant by hand on top of the picture.
// scan: true for a photo or a scan, an AI service could read it.
// A PDF with several pages: somebody has to say which one shows the plant.
// pages: how many, pictures: small PNG blobs of the first ones, null where a page could not be drawn.
export class PageChoice extends Error {
  constructor(pages, pictures) { super(`This PDF has ${pages} pages. Which one shows the plant?`); this.name = 'PageChoice'; this.pages = pages; this.pictures = pictures; }
}
export class FileError extends Error {
  constructor(message, { draw = false, scan = false } = {}) { super(message); this.name = 'FileError'; this.draw = draw; this.scan = scan; }
}
