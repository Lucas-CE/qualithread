# Qualithread

A free, open source web app for qualitative analysis, an alternative to ATLAS.ti: import interviews, code them, search and compare, and
export the project in the open REFI-QDA standard. It runs in the browser and keeps the data on the user's computer.
The interface is in English, with a switch to Spanish.

To add a text to the interface, write it in both languages with `tr('Open', 'Abrir')`, from `app/src/i18n.ts`.
The choice is saved in the browser; what people write in their projects is never translated.

**[See what it does](https://qualithread.lucascarrasco.cl)** · **[Open the app](https://analisis-cualitativo-seven.vercel.app)**

![Qualithread: interview on the page, with coded phrases](https://qualithread.lucascarrasco.cl/img/en-share.png)

| Folder | What is in it |
|---|---|
| [`app/`](app/README.md) | The app (Vite, React, TypeScript, SQLite in the browser) |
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

`npm run demo-project` saves the fictional example project as a `.qdpx` in `fixtures-externos/`.

## Contributing

Reports of real `.qdpx` files that open with something missing are the most useful: describe what is missing in an
issue, and never attach interviews or other private data.

## License

[MIT](LICENSE). The REFI-QDA files are MIT too: see [third-party notices](THIRD_PARTY_NOTICES.md). ATLAS.ti is a
trademark of its owner; this project is not affiliated with them.
