# AI Connect — Angular example: ask a document on your own AI

A small Angular app that answers questions about a sample document using
[AI Connect](https://github.com/tensorpass/aiconnect): the answer runs on each
visitor's own AI account (ChatGPT / Claude / Gemini …) through AI Wallet, so
the site pays nothing per answer and holds no provider key.

The page exposes one tool, `search_document`, to the visitor's model. The
model calls it, the search runs locally in the page over the document's
sections, and only the matching sections go back to the model — a tiny
retrieval-augmented chat with no backend.

Live demo: https://vishek9.github.io/angular-TyagiChat/

## Use your own document

- **Upload** a `.txt`, `.md`, `.csv` (up to 2 MB) or `.pdf` (up to 10 MB,
  text extracted client-side with [pdf.js](https://mozilla.github.io/pdf.js/);
  scanned/image PDFs have no readable text), or **paste text** into the box
  and load it.
- The text is chunked into sections in the browser, shown on the page, and
  `search_document` + mock answers search that document.
- **Back to sample document** restores the built-in library guide.
- Nothing is uploaded to any server: reading, chunking and searching all
  happen in the visitor's browser.

## Run it

```bash
npm install
npm start          # http://localhost:4200
```

Out of the box it runs in **mock mode**: no account, no key, no secret.
Answers are extracted locally from the document so you can try the UI anywhere.

## Turn on the real AI Connect connection

1. Create a public site key (signs you in to TensorPass in the browser):

   ```bash
   npx @tensorpass/aiconnect site-key <your-domain>
   ```

   The key starts with `tpk_`, is public, and also works on `localhost`.
2. Put it in `src/environments/environment.ts` (`tensorpassSiteKey`).
3. Install [AI Wallet](https://tensorpass.app/wallet), connect an AI account,
   reload the page and click **Connect your AI**.

That is the only plug-in point: `new AiConnect({ siteKey })` in
`src/app/app.component.ts`. The chat itself uses `runConversation` with the
local `search_document` tool; swap that tool for an MCP server
(`McpToolSource`) when the document lives on your backend.

## Screenshot

<!-- TODO: add screenshot.png of the running app here -->

## Notes

- No secrets in this repo; the site key is public by design.
- Built as a learning example by Vishek Tyagi — see also
  [TyagiDocChat](https://github.com/vishek9/TyagiDocChat), a RAG document chat
  with citations.
