# Fixtures

`transfer.ts.txt`, `portfolio.ts` and `engine.ts` are code for the reviewers
to review. All three contain bugs that were put there on purpose, listed in
the matching `*.truth.json`. `portfolio.ts` and `engine.ts` also contain code
that looks wrong and is right (the decoys in their truth files).

No file says so in a comment, because the reviewers read the file as it is.
Do not import `portfolio.ts` or `engine.ts` from anything but their own
tests, and do not fix them.

`portfolio.proof.test.ts` and `engine.proof.test.ts` run the code and show
each planted bug misbehaving and each decoy behaving, so the truth files are
checked against the code and not just asserted.
