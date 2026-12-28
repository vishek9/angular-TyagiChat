import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AiConnect, finalAnswer, runConversation } from '@tensorpass/aiconnect';
import { environment } from '../environments/environment';
import { DOCUMENT_SECTIONS, DOCUMENT_TITLE, searchDocument } from './document';
import { mockAnswer } from './mock-answer';

interface Turn { question: string; answer: string; }

const SYSTEM =
  'You answer questions about the Riverside Community Library guide. ' +
  'Always call search_document first and answer only from what it returns. ' +
  'If the document does not say, say so plainly.';

// The site's own tool: the visitor's model calls it, the search runs locally
// in the page, and only the matching sections go back to the model.
const documentTools = {
  async listTools() {
    return [{
      name: 'search_document',
      description: 'Search the library guide and return the sections matching the query.',
      inputSchema: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Words from the question' } },
        required: ['query'],
      },
    }];
  },
  async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    if (name !== 'search_document') throw new Error(`Unknown tool ${name}`);
    return searchDocument(String(args['query'] ?? ''));
  },
};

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
        <h2>{{ title }}</h2>
        @for (s of sections; track s.heading) {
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
        @if (error()) { <p role="alert">{{ error() }}</p> }
        <form (ngSubmit)="ask()">
          <input name="question" [(ngModel)]="question" [disabled]="busy()"
                 placeholder="e.g. When does the book club meet?" aria-label="Your question" />
          <button type="submit" [disabled]="busy() || !question.trim()">Ask</button>
        </form>
        <p class="hint">Try: opening hours · how many books can I borrow · study room booking · late fine</p>
      </section>
    </main>
  `,
  styles: [`
    main{max-width:820px;margin:0 auto;padding:32px 20px 64px}
    .sub{color:#94a3b8}.card{background:#1e293b;border:1px solid #334155;border-radius:14px;padding:20px;margin:20px 0}
    h3{margin:16px 0 4px}p{line-height:1.55}.answer{white-space:pre-wrap}
    form{display:flex;gap:10px;margin-top:16px}input{flex:1;padding:12px;border-radius:10px;border:1px solid #475569;background:#0f172a;color:#e2e8f0}
    button{padding:12px 20px;border:0;border-radius:10px;background:#38bdf8;color:#082f49;font-weight:600;cursor:pointer}
    button:disabled{opacity:.5;cursor:default}.hint{color:#94a3b8;font-size:.9em}a{color:#38bdf8}
  `],
})
export class AppComponent implements OnInit, OnDestroy {
  title = DOCUMENT_TITLE;
  sections = DOCUMENT_SECTIONS;
  question = '';
  turns = signal<Turn[]>([]);
  streaming = signal('');
  error = signal('');
  busy = signal(false);
  status = signal('Checking for AI Wallet…');
  canConnect = signal(false);

  private client: AiConnect | null = null;
  private transcript: Array<{ role: string; content: string }> = [{ role: 'system', content: SYSTEM }];
  private unsubscribe: (() => void) | null = null;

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
          tools: documentTools as never,
          messages: [...this.transcript, asked] as never,
          onText: (delta: string) => this.streaming.update((t) => t + delta),
        });
        this.transcript = [...this.transcript, asked, ...(added as Array<{ role: string; content: string }>)];
        const answer = finalAnswer(added as never)?.content ?? this.streaming();
        this.turns.update((t) => [...t, { question, answer }]);
        this.streaming.set('');
      } else {
        // No wallet / no site key: local mock so the example always runs.
        this.turns.update((t) => [...t, { question, answer: mockAnswer(question) }]);
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      this.busy.set(false);
    }
  }
}
