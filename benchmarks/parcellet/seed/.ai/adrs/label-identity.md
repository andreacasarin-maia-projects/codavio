# Label identity and display

Labels compare by trimming surrounding whitespace and lowercasing. The printed representation retains the original spelling and whitespace supplied by the dispatcher. This keeps identity comparisons consistent without changing what is displayed.

A parcel has at most three labels because the scanner supports three. Single-label additions reject an equivalent label and reject a new label at the cap.
