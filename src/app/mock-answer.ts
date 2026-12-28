import { searchDocument } from './document';
// Local extractive fallback used when no AI Wallet / site key is available,
// so the example runs anywhere with no account and no secret.
export function mockAnswer(question: string): string {
  return `Mock mode (no AI connection): based on the document, here is the relevant part:\n\n${searchDocument(question)}`;
}
