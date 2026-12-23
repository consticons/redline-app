// Why a file could not be read. message can be shown as it is.
// draw: true if it makes sense to build the plant by hand on top of the picture.
export class FileError extends Error {
  constructor(message, { draw = false } = {}) { super(message); this.name = 'FileError'; this.draw = draw; }
}
