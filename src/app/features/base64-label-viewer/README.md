# Base64 Label Viewer

The viewer decodes and renders label data locally in the browser. It does not send label contents to an external service.

## Rendering engines and limits

- PNG and JPEG previews use the browser's `createImageBitmap` and object URLs. Images over 40 million pixels are rejected to limit memory use. Browser codec support can vary.
- PDFs are rendered from the decoded bytes with PDF.js. Only the current page is rendered, PNG downloads of a page are exported at 300 dpi, and the matching PDF.js worker and support assets are bundled locally. Encrypted, malformed, or unsupported PDFs show an error.
- ZPL is rendered locally with `zplr`. It supports many common text, position, barcode, QR, and graphic commands, but it is not a Zebra printer emulator. Some commands are partial or unsupported; renderer diagnostics are surfaced when available. Every label in a job can be paged through. Printer density can be set to 203, 300 or 600 dpi. Rendering is bounded to 8,192 pixels per dimension, 40 million pixels per job, 2 MB per graphic, 4 MB of session assets, 25,000 expanded commands, and 10 labels.
- Automatic ZPL recognition requires a complete `^XA` / `^XZ` label and a recognized label command. Inconclusive or unrecognized content can be manually assigned a format, but an override does not guarantee that the content can be rendered.
- Base64 text is limited to 32 MB. Original decoded content remains available for download even when preview rendering fails.

These previews are intended for inspection. Confirm print output against the target printer and firmware for production use.
