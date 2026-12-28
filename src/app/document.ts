export interface DocSection { heading: string; text: string; }

export const DOCUMENT_TITLE = 'Sample document: Riverside Community Library guide';
export const DOCUMENT_SECTIONS: DocSection[] = [
  { heading: 'Opening hours', text: 'The library is open Monday to Saturday, 9 AM to 8 PM. On Sundays it opens from 10 AM to 2 PM. The reading room closes 15 minutes before the library.' },
  { heading: 'Membership', text: 'Membership is free for residents. Bring one photo ID and one address proof. Members can borrow up to five books for 21 days and renew twice online.' },
  { heading: 'Study rooms', text: 'Four study rooms seat up to six people. Rooms can be booked for two hours at a time at the front desk. Bookings open seven days in advance.' },
  { heading: 'Events', text: 'Story time for children runs every Saturday at 11 AM. The book club meets on the last Friday of each month at 6 PM. Coding workshops for beginners run on the first Sunday of each month.' },
  { heading: 'Returns and fines', text: 'Books can be returned at the front desk or the drop box outside the main entrance. Late returns cost 5 rupees per book per day, capped at the price of the book.' },
];

const MAX_SECTION_CHARS = 1000;

/** Split raw uploaded/pasted text into searchable sections, client-side. */
export function chunkText(raw: string): DocSection[] {
  const text = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
  if (!text) return [];
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const sections: DocSection[] = [];
  let heading = 'Document';
  let buf = '';

  const flush = () => {
    if (buf.trim()) sections.push({ heading, text: buf.trim() });
    buf = '';
  };
  const addChunk = (chunk: string) => {
    if (buf && buf.length + chunk.length + 1 > MAX_SECTION_CHARS) flush();
    buf = buf ? `${buf}\n${chunk}` : chunk;
    while (buf.length > MAX_SECTION_CHARS) {
      // Hard-split a very long block at a sentence/space boundary.
      let cut = buf.lastIndexOf('. ', MAX_SECTION_CHARS);
      if (cut < MAX_SECTION_CHARS / 2) cut = buf.lastIndexOf(' ', MAX_SECTION_CHARS);
      if (cut < 1) cut = MAX_SECTION_CHARS;
      sections.push({ heading, text: buf.slice(0, cut + 1).trim() });
      buf = buf.slice(cut + 1).trim();
    }
  };

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const md = line.match(/^#{1,6}\s+(.*)$/);
      const looksHeading =
        md || (line.length <= 80 && !/[.!?;,]$/.test(line) && lines.length > 1 && line === lines[0]);
      if (md) {
        flush();
        heading = md[1].trim() || 'Document';
      } else if (looksHeading && buf) {
        flush();
        heading = line;
      } else if (looksHeading && !buf && sections.length === 0 && heading === 'Document') {
        heading = line;
      } else {
        addChunk(line);
      }
    }
  }
  flush();
  return sections.length ? sections : [{ heading: 'Document', text }];
}

export function searchSections(sections: DocSection[], query: string): string {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const scored = sections.map((s) => ({
    s,
    score: words.reduce(
      (n, w) => n + ((s.heading + ' ' + s.text).toLowerCase().includes(w) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);
  const hits = scored.filter((x) => x.score > 0).slice(0, 2);
  const chosen = hits.length ? hits : scored.slice(0, 1);
  return chosen.map((x) => `## ${x.s.heading}\n${x.s.text}`).join('\n\n');
}

export function searchDocument(query: string, sections: DocSection[] = DOCUMENT_SECTIONS): string {
  return searchSections(sections, query);
}
