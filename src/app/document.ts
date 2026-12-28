export const DOCUMENT_TITLE = 'Sample document: Riverside Community Library guide';
export const DOCUMENT_SECTIONS = [
  { heading: 'Opening hours', text: 'The library is open Monday to Saturday, 9 AM to 8 PM. On Sundays it opens from 10 AM to 2 PM. The reading room closes 15 minutes before the library.' },
  { heading: 'Membership', text: 'Membership is free for residents. Bring one photo ID and one address proof. Members can borrow up to five books for 21 days and renew twice online.' },
  { heading: 'Study rooms', text: 'Four study rooms seat up to six people. Rooms can be booked for two hours at a time at the front desk. Bookings open seven days in advance.' },
  { heading: 'Events', text: 'Story time for children runs every Saturday at 11 AM. The book club meets on the last Friday of each month at 6 PM. Coding workshops for beginners run on the first Sunday of each month.' },
  { heading: 'Returns and fines', text: 'Books can be returned at the front desk or the drop box outside the main entrance. Late returns cost 5 rupees per book per day, capped at the price of the book.' },
];
export function searchDocument(query: string): string {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const scored = DOCUMENT_SECTIONS.map((s) => ({
    s,
    score: words.reduce((n, w) => n + ((s.heading + ' ' + s.text).toLowerCase().includes(w) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  const hits = scored.filter((x) => x.score > 0).slice(0, 2);
  const chosen = hits.length ? hits : scored.slice(0, 1);
  return chosen.map((x) => `## ${x.s.heading}\n${x.s.text}`).join('\n\n');
}
