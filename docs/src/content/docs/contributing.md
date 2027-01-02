---
title: Contribute code
description: Run Qualithread on your computer and send a change.
---

You need Node 22.

```bash
git clone https://github.com/Lucas-CE/qualithread.git
cd qualithread/app
npm ci
npm run dev
```

Before sending a change:

```bash
npm test && npm run lint && npm run build
```

- Every text on screen is written in both languages, with `tr('Open', 'Abrir')`.
- Every change a person makes is a command with its exact inverse, in `app/src/store`.
- The app never writes a finding nor decides whether a phrase contradicts one.

The details of each part are in [`app/README.md`](https://github.com/Lucas-CE/qualithread/blob/main/app/README.md).

Reports of real `.qdpx` files that open with something missing are the most useful. Describe what is missing and **never attach interviews or other private data**.
