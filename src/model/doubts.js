// Every kind of doubt, by its code. Code decides by the code alone, the sentences
// are only for people and can be changed or translated at any time.
// {tag} is the name of the part, {value} what was chosen.
export const DOUBTS = {
  // reading
  'no-tag': 'No tag was found for this one.',
  'tag-twice': '{tag} was found more than once.',
  'tag-far': 'Its tag stands far away from it.',
  'text-left': 'This text stands on the drawing, but it is not clear where it belongs.',
  'type-unknown': 'This symbol was not recognised.',
  'type-guess': 'It is read as {value}, but that is not certain.',
  'pipe-guess': 'It is not certain that this is a pipe.',
  'direction-guess': 'The flow direction is not on the drawing. This one is assumed.',
  'end-open': 'This pipe ends in the open.',
  'end-guess': 'It is not certain where this pipe is connected.',
  'cross-or-branch': 'Two pipes meet here. It is not certain that they are connected.',
  'sides-guess': 'It is not certain which two pipes belong to the same side.',
  'size-missing': 'No pipe size is printed.',
  'size-guess': 'It is not certain that this pipe size belongs here.',
  'value-guess': 'This value is hard to read.',
  'link-guess': 'It is not certain that these two pipes on different sheets are the same.',
  'link-missing': 'The other end of this pipe is on a sheet that is not here.',
  'part-missing': 'Something seems to be missing here.',
  // what a drawing rarely says
  'purpose-guess': 'The drawing does not say what the plant is for.',
  'group-guess': 'It is not on the drawing how many of these have to run.',
  'normal-guess': 'It is not on the drawing if this valve is open while the plant runs.',
  'fail-guess': 'It is not on the drawing what this valve does without air or power.',
  // Ways that meet or part. The value of an option is { items: [ids], and one of
  //   loads: [share of the need that each way carries alone]
  //   roles: [must, one, share or extra]   what: one, share or only }
  'ways-load': 'It is not on the drawing how much each of these ways can carry alone.',
  'ways-needed': 'It is not on the drawing if all of these streams are needed.',
  'ways-outlet': 'It is not on the drawing how these outlets share the flow.',
  'other': '',
};
export const sentence = (d, { tag = '', value = '' } = {}) => d.text || (DOUBTS[d.code] ?? '').replace('{tag}', tag).replace('{value}', value);
