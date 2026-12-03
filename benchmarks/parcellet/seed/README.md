# Parcellet

Parcellet manages labels on parcels stored in a JSON file. It requires Node.js 22 or newer and has no dependencies.

```sh
node bin/parcellet.mjs list examples/store.json
node bin/parcellet.mjs add-label examples/store.json P1 ' Blue '
npm test
```

`list STORE` prints the parcel array as JSON. `add-label STORE ID LABEL` adds a label and prints `ok`. Labels retain their literal spelling and whitespace for display. Comparison ignores surrounding whitespace and case. A label must have a trimmed length of 1–24 JavaScript string units, and a parcel may have at most three labels. Adding an equivalent label is an error.
