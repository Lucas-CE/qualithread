# Qualithread

A free, open source app for qualitative analysis, one more option next to ATLAS.ti, NVivo or MAXQDA. It helps you go
from your interviews to findings you can defend:

1. **Question**: what you want to find out and what you believe before reading.
2. **Read**: mark phrases in text, PDF, photos, audio and video, and label them.
3. **Findings**: write what you found, with the phrases that support it and those that do not fit.
4. **Write**: turn the findings into a chapter and save it as Word.

The app never writes a finding nor decides whether a phrase contradicts one. Codes, networks, tables and reports are
there too, and projects come in and go out in the open REFI-QDA standard (`.qdpx`). It runs in the browser and keeps
the data on the user's computer. The interface is in English and Spanish.

To add a text to the interface, write it in both languages with `tr('Open', 'Abrir')`, from `app/src/i18n.ts`.
The choice is saved in the browser; what people write in their projects is never translated.

**[See what it does](https://qualithread.lucascarrasco.cl)** · **[Open the app](https://analisis-cualitativo-seven.vercel.app)** · **[Read the guide](https://lucas-ce.github.io/qualithread/)**

![Qualithread: a finding with the phrases that support it](https://qualithread.lucascarrasco.cl/img/en-share.png)

| Folder | What is in it |
|---|---|
| [`app/`](app/README.md) | The app (Vite, React, TypeScript, SQLite in the browser) |
| `docs/` | The documentation, in English and Spanish ([Starlight](https://starlight.astro.build)) |
| `refi-qda/` | Official XSDs of the standard, its PDF specification and a validated sample `.qdpx`, used by the tests |
| `fixtures-externos/` | Real exports for tests. Git-ignored; see "Real test files" in [`app/README.md`](app/README.md) |

## Run and check

Needs Node 22.

```bash
cd app
npm ci
npm run dev
npm test && npm run lint && npm run build
```

The documentation: `cd docs && npm ci && npm run dev`.

`npm run demo-project` saves the fictional example project as a `.qdpx` in `fixtures-externos/`.

## Contributing

Reports of real `.qdpx` files that open with something missing are the most useful: describe what is missing in an
issue, and never attach interviews or other private data.

## License

[MIT](LICENSE). The REFI-QDA files are MIT too: see [third-party notices](THIRD_PARTY_NOTICES.md). ATLAS.ti,
NVivo and MAXQDA are trademarks of their owners; this project is not affiliated with them.
