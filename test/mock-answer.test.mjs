// Smoke test of the retrieval logic mirrored from src/app/document.ts
import { test } from 'node:test';
import assert from 'node:assert';
const sections = [
  { heading: 'Events', text: 'The book club meets on the last Friday of each month at 6 PM.' },
  { heading: 'Membership', text: 'Members can borrow up to five books for 21 days.' },
];
function search(query) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  return sections
    .map((s) => ({ s, score: words.filter((w) => (s.heading + s.text).toLowerCase().includes(w)).length }))
    .sort((a, b) => b.score - a.score)[0].s;
}
test('book club question finds Events', () => {
  assert.equal(search('When does the book club meet?').heading, 'Events');
});
test('borrow question finds Membership', () => {
  assert.equal(search('How many books can I borrow?').heading, 'Membership');
});
