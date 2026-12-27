# Base64 Label Viewer and Decoder

Single-page Angular app with two tools: a viewer for Base64 shipping labels (ZPL, PNG, JPEG, PDF) and a general Base64 decoder. Everything runs in the browser; label data is not sent to a service.

## Requirements

- Node.js 22.x
- npm

## Run locally

```bash
npm install
npm start
```

Open the URL printed by Angular CLI (normally `http://localhost:4200`). Build with `npm run build` and test with `npm test`.

## Structure

- `src/app/app.component.ts` — page header, tool tabs and theme switch
- `src/app/features/base64-label-viewer` — the viewer; its README lists rendering engines and limits
- `src/app/features/base64-decoder` — decodes any Base64 to text, or to a downloadable file
- `src/app/core/services/theme.service.ts` — light and dark mode
- `src/assets/fonts` — bundled Inter font (SIL Open Font License)
