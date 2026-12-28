import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AiConnect, finalAnswer, runConversation } from '@tensorpass/aiconnect';
import { environment } from '../environments/environment';
import { DOCUMENT_SECTIONS, DOCUMENT_TITLE, DocSection, chunkText, searchSections } from './document';
import { mockAnswer } from './mock-answer';

interface Turn { question: string; answer: string; }

const TEXT_LIMIT = 2 * 1024 * 1024; // 2 MB
const PDF_LIMIT = 10 * 1024 * 1024; // 10 MB
const TEXT_EXTS = ['.txt', '.md', '.csv'];

function systemPrompt(title: string): string {
  return (
    `You answer questions about the document "${title}". ` +
    'Always call search_document first and answer only from what it returns. ' +
    'If the document does not say, say so plainly.'
  );
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule],
  template: `
    <main>
      <h1>Ask the document — on your own AI</h1>
      <p class="sub">
        Angular + <a href="https://github.com/tensorpass/aiconnect">AI Connect</a> example.
        Answers run on the visitor's own AI account (AI Wallet); this site holds no provider key.
      </p>

      <section class="card">
        <h2>Use your own document</h2>
        <p class="hint">
          Upload a .txt, .md, .csv or .pdf file, or paste text below.
          Everything is read and searched <strong>in your browser only</strong> —
          your document is never uploaded to any server.
          Limits: 2 MB for text files, 10 MB for PDF.
        </p>
        <div class="row">
          <input type="file" accept=".txt,.md,.csv,.pdf,text/plain,text/markdown,text/csv,application/pdf"
                 (change)="onFile($event)" [disabled]="loadingDoc()" aria-label="Upload a document" />
          @if (isCustom()) {
            <button type="button" class="ghost" (click)="useSample()" [disabled]="loadingDoc()">
              Back to sample document
            </button>
          }
        </div>
        <textarea [(ngModel)]="pasteText" name="paste" rows="5" [disabled]="loadingDoc()"
                  placeholder="…or paste your document text here"
                  aria-label="Paste document text"></textarea>
        <div class="row">
          <button type="button" (click)="loadPasted()" [disabled]="loadingDoc() || !pasteText.trim()">
            Load pasted text
          </button>
          @if (loadingDoc()) { <span role="status">Reading document…</span> }
        </div>
        @if (docError()) { <p role="alert" class="err">{{ docError() }}</p> }
        @if (docNote()) { <p role="status" class="hint">{{ docNote() }}</p> }
      </section>

      <section class="card doc">
        <h2>{{ title() }}</h2>
        <p class="hint">{{ sections().length }} section(s) · searched locally in this page</p>
        @for (s of sections(); track $index) {
          <h3>{{ s.heading }}</h3><p>{{ s.text }}</p>
        }
      </section>

      <section class="card">
        <p role="status">{{ status() }}</p>
        @if (canConnect()) {
          <button type="button" (click)="connect()">Connect your AI</button>
        }
        @for (turn of turns(); track $index) {
          <article><p><strong>{{ turn.question }}</strong></p><p class="answer">{{ turn.answer }}</p></article>
        }
        @if (streaming()) { <p class="answer">{{ streaming() }}</p> }
        @if (error()) { <p role="alert" class="err">{{ error() }}</p> }
        <form (ngSubmit)="ask()">
          <input name="question" [(ngModel)]="question" [disabled]="busy()"
                 placeholder="Ask about the document above" aria-label="Your question" />
          <button type="submit" [disabled]="busy() || !question.trim()">Ask</button>
        </form>
        @if (!isCustom()) {
          <p class="hint">Try: opening hours · how many books can I borrow · study room booking · late fine</p>
        }
      </section>
    </main>
  `,
  styles: [`
    main{max-width:820px;margin:0 auto;padding:32px 20px 64px}
    .sub{color:#94a3b8}.card{background:#1e293b;border:1px solid #334155;border-radius:14px;padding:20px;margin:20px 0}
    .doc{max-height:480px;overflow:auto}
    h3{margin:16px 0 4px}p{line-height:1.55}.answer{white-space:pre-wrap}
    form{display:flex;gap:10px;margin-top:16px}
    input[name=question]{flex:1;padding:12px;border-radius:10px;border:1px solid #475569;background:#0f172a;color:#e2e8f0}
    textarea{width:100%;box-sizing:border-box;margin-top:12px;padding:12px;border-radius:10px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;font:inherit}
    button{padding:12px 20px;border:0;border-radius:10px;background:#38bdf8;color:#082f49;font-weight:600;cursor:pointer}
    button.ghost{background:transparent;color:#38bdf8;border:1px solid #38bdf8}
    button:disabled{opacity:.5;cursor:default}.hint{color:#94a3b8;font-size:.9em}a{color:#38bdf8}
    .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}
    .err{color:#fca5a5}
  `],
})
export class AppComponent implements OnInit, OnDestroy {
  title = signal(DOCUMENT_TITLE);
  sections = signal<DocSection[]>(DOCUMENT_SECTIONS);
  isCustom = signal(false);
  docError = signal('');
  docNote = signal('');
  loadingDoc = signal(false);
  pasteText = '';
  question = '';
  turns = signal<Turn[]>([]);
  streaming = signal('');
  error = signal('');
  busy = signal(false);
  status = signal('Checking for AI Wallet…');
  canConnect = signal(false);

  private client: AiConnect | null = null;
  private transcript: Array<{ role: string; content: string }> = [
    { role: 'system', content: systemPrompt(DOCUMENT_TITLE) },
  ];
  private unsubscribe: (() => void) | null = null;

  // The site's own tool: the visitor's model calls it, the search runs locally
  // in the page over the current document, and only matching sections go back.
  private documentTools = {
    listTools: async () => [{
      name: 'search_document',
      description: 'Search the current document and return the sections matching the query.',
      inputSchema: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Words from the question' } },
        required: ['query'],
      },
    }],
    callTool: async (name: string, args: Record<string, unknown>): Promise<string> => {
      if (name !== 'search_document') throw new Error(`Unknown tool ${name}`);
      return searchSections(this.sections(), String(args['query'] ?? ''));
    },
  };

  ngOnInit(): void {
    if (!environment.tensorpassSiteKey) {
      this.status.set('Mock mode: no site key set, so answers are extracted locally from the document. Add a public tpk_ site key in src/environments/environment.ts to answer on the visitor\'s AI.');
      return;
    }
    // Real AI Connect connection plugs in here: the public site key turns on
    // free answers / Sign in with TensorPass; the visitor's AI Wallet answers.
    this.client = new AiConnect({ siteKey: environment.tensorpassSiteKey });
    const render = (state: { status: string; providerName?: string; message?: string }) => {
      this.canConnect.set(state.status === 'disconnected' || state.status === 'error');
      this.status.set(
        state.status === 'connected' ? `Answered by your ${state.providerName} account.`
        : state.status === 'noWallet' ? 'No AI Wallet found. Install AI Wallet, or answers will use local mock mode.'
        : state.status === 'disconnected' ? 'Use your own AI on this site.'
        : state.status === 'connecting' ? 'Approve this site in the AI Wallet window.'
        : state.status === 'error' ? (state.message ?? 'Connection failed.')
        : 'Checking for AI Wallet…',
      );
    };
    render(this.client.state as never);
    this.unsubscribe = this.client.subscribe(render as never) as unknown as () => void;
  }

  ngOnDestroy(): void { this.unsubscribe?.(); }

  connect(): void { void this.client?.connect(); }

  private setDocument(title: string, sections: DocSection[], custom: boolean, note: string): void {
    this.title.set(title);
    this.sections.set(sections);
    this.isCustom.set(custom);
    this.docNote.set(note);
    this.docError.set('');
    this.turns.set([]);
    this.streaming.set('');
    this.error.set('');
    this.transcript = [{ role: 'system', content: systemPrompt(title) }];
  }

  useSample(): void {
    this.pasteText = '';
    this.setDocument(DOCUMENT_TITLE, DOCUMENT_SECTIONS, false, 'Sample document loaded.');
  }

  loadPasted(): void {
    const sections = chunkText(this.pasteText);
    if (!sections.length) {
      this.docError.set('Paste some text first — the box is empty.');
      return;
    }
    this.setDocument('Your pasted document', sections, true,
      `Loaded pasted text: ${sections.length} section(s). Ask a question below.`);
  }

  async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // allow re-selecting the same file later
    if (!file) return;
    this.docError.set('');
    this.docNote.set('');
    const name = file.name;
    const lower = name.toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    const isText = TEXT_EXTS.some((e) => lower.endsWith(e));
    if (!isPdf && !isText) {
      this.docError.set(`"${name}" is not supported. Please choose a .txt, .md, .csv or .pdf file.`);
      return;
    }
    const limit = isPdf ? PDF_LIMIT : TEXT_LIMIT;
    if (file.size > limit) {
      this.docError.set(
        `"${name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB — over the ${isPdf ? '10' : '2'} MB limit. Please use a smaller file.`);
      return;
    }
    this.loadingDoc.set(true);
    try {
      const text = isPdf ? await this.extractPdfText(file) : await file.text();
      const sections = chunkText(text);
      if (!sections.length) {
        this.docError.set(isPdf
          ? `No readable text found in "${name}" — it may be a scanned/image PDF. Try a text-based PDF, or paste the text instead.`
          : `"${name}" appears to be empty.`);
        return;
      }
      this.setDocument(name, sections, true,
        `Loaded "${name}": ${sections.length} section(s), read in your browser only. Ask a question below.`);
    } catch (err) {
      this.docError.set(`Could not read "${name}": ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      this.loadingDoc.set(false);
    }
  }

  /** Extract text from a PDF entirely client-side with pdf.js (lazy-loaded). */
  private async extractPdfText(file: File): Promise<string> {
    const pdfjs = await import('pdfjs-dist');
    // Worker is copied next to the app by angular.json assets; relative to base href.
    pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs';
    const data = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let line = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        line += item.str;
        if (item.hasEOL) { lines.push(line.trim()); line = ''; }
        else line += ' ';
      }
      if (line.trim()) lines.push(line.trim());
      pages.push(lines.filter(Boolean).join('\n'));
    }
    await loadingTask.destroy();
    return pages.join('\n\n');
  }

  async ask(): Promise<void> {
    const question = this.question.trim();
    if (!question || this.busy()) return;
    this.question = '';
    this.error.set('');
    this.busy.set(true);
    try {
      const state = this.client?.state as { status: string; session?: unknown } | undefined;
      if (this.client && state?.status === 'connected') {
        this.streaming.set('');
        const asked = { role: 'user', content: question };
        const added = await runConversation({
          session: state.session as never,
          tools: this.documentTools as never,
          messages: [...this.transcript, asked] as never,
          onText: (delta: string) => this.streaming.update((t) => t + delta),
        });
        this.transcript = [...this.transcript, asked, ...(added as Array<{ role: string; content: string }>)];
        const answer = finalAnswer(added as never)?.content ?? this.streaming();
        this.turns.update((t) => [...t, { question, answer }]);
        this.streaming.set('');
      } else {
        // No wallet / no site key: local mock so the example always runs.
        this.turns.update((t) => [...t, { question, answer: mockAnswer(question, this.sections()) }]);
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      this.busy.set(false);
    }
  }
}
