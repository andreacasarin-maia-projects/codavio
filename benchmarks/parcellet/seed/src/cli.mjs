import { addLabel } from './labels.mjs';
import { load, save } from './store.mjs';

export async function run(args) {
  const [command, path, id, label] = args;
  if (command === 'list' && args.length === 2) {
    const doc = await load(path);
    console.log(JSON.stringify(doc.parcels));
    return;
  }
  if (command === 'add-label' && args.length === 4) {
    const doc = await load(path);
    const parcel = doc.parcels.find(item => item.id === id);
    if (!parcel) throw new Error(`Parcel not found: ${id}`);
    parcel.labels = addLabel(parcel.labels ?? [], label);
    await save(path, doc);
    console.log('ok');
    return;
  }
  throw new Error('Usage: parcellet list STORE | add-label STORE ID LABEL');
}
