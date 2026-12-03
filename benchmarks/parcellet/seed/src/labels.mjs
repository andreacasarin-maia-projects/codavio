export function key(value) {
  return value.trim().toLowerCase();
}

export function addLabel(existing, raw) {
  if (typeof raw !== 'string' || raw.trim().length < 1 || raw.trim().length > 24) {
    throw new Error('Label must be a string with trimmed length 1–24');
  }
  if (existing.some(label => key(label) === key(raw))) {
    throw new Error('Label already exists');
  }
  if (existing.length >= 3) {
    throw new Error('A parcel may have at most 3 labels');
  }
  return [...existing, raw];
}
