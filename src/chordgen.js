// Music-theory foundation for the extended chord builder: twelve tonics,
// construction directions (triad → seventh → ninth, added tones, suspensions)
// and an automatic guitar voicing finder (standard tuning, root in the bass).

// Tonic list uses practical guitar spellings (Db, Eb, Ab, Bb) so chord ids
// map to the familiar names: Cmaj7, Ebm7, Bbmaj9, F#sus4, ...
export const ROOTS = [
  { id: 'C',  letter: 'C', alter: 0,  pc: 0 },
  { id: 'Db', letter: 'D', alter: -1, pc: 1 },
  { id: 'D',  letter: 'D', alter: 0,  pc: 2 },
  { id: 'Eb', letter: 'E', alter: -1, pc: 3 },
  { id: 'E',  letter: 'E', alter: 0,  pc: 4 },
  { id: 'F',  letter: 'F', alter: 0,  pc: 5 },
  { id: 'F#', letter: 'F', alter: 1,  pc: 6 },
  { id: 'G',  letter: 'G', alter: 0,  pc: 7 },
  { id: 'Ab', letter: 'A', alter: -1, pc: 8 },
  { id: 'A',  letter: 'A', alter: 0,  pc: 9 },
  { id: 'Bb', letter: 'B', alter: -1, pc: 10 },
  { id: 'B',  letter: 'B', alter: 0,  pc: 11 },
];
const ROOT_BY_ID = Object.fromEntries(ROOTS.map((r) => [r.id, r]));

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

// Construction directions (families of chords built from the tonic).
export const CHORD_DIRECTIONS = [
  { id: 'triad',   qualities: ['maj', 'min', 'dim'] },
  { id: 'seventh', qualities: ['maj7', 'dom7', 'min7', 'm7b5', 'dim7'] },
  { id: 'ninth',   qualities: ['maj9', 'dom9', 'min9'] },
  { id: 'add',     qualities: ['add9', 'six', 'min6'] },
  { id: 'sus',     qualities: ['sus2', 'sus4', 'dom7sus4'] },
];

// quality: intervals in semitones from the tonic (9th = 14), degrees for the
// interval formula, suffix for the chord id, optional fifth for 9th voicings.
export const CHORD_QUALITIES = {
  maj:      { suffix: '',      disp: '',      direction: 'triad',   intervals: [0, 4, 7],           degrees: ['1', '3', '5'] },
  min:      { suffix: 'm',     disp: 'm',     direction: 'triad',   intervals: [0, 3, 7],           degrees: ['1', '♭3', '5'] },
  dim:      { suffix: 'dim',   disp: 'dim',   direction: 'triad',   intervals: [0, 3, 6],           degrees: ['1', '♭3', '♭5'] },
  maj7:     { suffix: 'maj7',  disp: 'maj7',  direction: 'seventh', intervals: [0, 4, 7, 11],       degrees: ['1', '3', '5', '7'] },
  min7:     { suffix: 'm7',    disp: 'm7',    direction: 'seventh', intervals: [0, 3, 7, 10],       degrees: ['1', '♭3', '5', '♭7'] },
  dom7:     { suffix: '7',     disp: '7',     direction: 'seventh', intervals: [0, 4, 7, 10],       degrees: ['1', '3', '5', '♭7'] },
  m7b5:     { suffix: 'm7b5',  disp: 'm7♭5',  direction: 'seventh', intervals: [0, 3, 6, 10],       degrees: ['1', '♭3', '♭5', '♭7'] },
  dim7:     { suffix: 'dim7',  disp: 'dim7',  direction: 'seventh', intervals: [0, 3, 6, 9],        degrees: ['1', '♭3', '♭5', '♭♭7'] },
  maj9:     { suffix: 'maj9',  disp: 'maj9',  direction: 'ninth',   intervals: [0, 4, 7, 11, 14],   degrees: ['1', '3', '5', '7', '9'],   omitFifth: true },
  min9:     { suffix: 'm9',    disp: 'm9',    direction: 'ninth',   intervals: [0, 3, 7, 10, 14],   degrees: ['1', '♭3', '5', '♭7', '9'], omitFifth: true },
  dom9:     { suffix: '9',     disp: '9',     direction: 'ninth',   intervals: [0, 4, 7, 10, 14],   degrees: ['1', '3', '5', '♭7', '9'],  omitFifth: true },
  add9:     { suffix: 'add9',  disp: 'add9',  direction: 'add',     intervals: [0, 4, 7, 14],       degrees: ['1', '3', '5', '9'] },
  six:      { suffix: '6',     disp: '6',     direction: 'add',     intervals: [0, 4, 7, 9],        degrees: ['1', '3', '5', '6'] },
  min6:     { suffix: 'm6',    disp: 'm6',    direction: 'add',     intervals: [0, 3, 7, 9],        degrees: ['1', '♭3', '5', '6'] },
  sus2:     { suffix: 'sus2',  disp: 'sus2',  direction: 'sus',     intervals: [0, 2, 7],           degrees: ['1', '2', '5'] },
  sus4:     { suffix: 'sus4',  disp: 'sus4',  direction: 'sus',     intervals: [0, 5, 7],           degrees: ['1', '4', '5'] },
  dom7sus4: { suffix: '7sus4', disp: '7sus4', direction: 'sus',     intervals: [0, 5, 7, 10],       degrees: ['1', '4', '5', '♭7'] },
};

// Standard tuning, low E = string 0.
const OPEN_PC = [4, 9, 2, 7, 11, 4];
const OPEN_MIDI = [40, 45, 50, 55, 59, 64];
const MAX_FRET = 12;
const MAX_SPAN = 4;

function accidental(alter) {
  if (alter === 0) return '';
  if (alter === 1) return '♯';
  if (alter === -1) return '♭';
  if (alter === 2) return '♯♯';
  if (alter === -2) return '♭♭';
  return alter > 0 ? '♯'.repeat(alter) : '♭'.repeat(-alter);
}

export function rootDisplay(root) {
  return root.letter + accidental(root.alter);
}

const rootLetterIdx = (root) => LETTERS.indexOf(root.letter);

// Spell a chord tone from its interval degree (1, 3, 5, 7, 9 ...).
function spellInterval(root, interval, degree) {
  const num = parseInt(String(degree).replace(/[^\d]/g, ''), 10) || 1;
  const step = (num - 1) % 7;
  const li = (rootLetterIdx(root) + step) % 7;
  const letter = LETTERS[li];
  const targetPc = (root.pc + interval) % 12;
  let alter = ((targetPc - LETTER_PC[li] + 6) % 12 + 12) % 12 - 6;
  return letter + accidental(alter);
}

export function chordTones(rootId, qualityId) {
  const root = ROOT_BY_ID[rootId];
  const q = CHORD_QUALITIES[qualityId];
  return q.intervals.map((iv, i) => spellInterval(root, iv, q.degrees[i]));
}

export function chordId(rootId, qualityId) {
  return rootId + CHORD_QUALITIES[qualityId].suffix;
}

export function chordDisplayName(rootId, qualityId) {
  const root = ROOT_BY_ID[rootId];
  return rootDisplay(root) + CHORD_QUALITIES[qualityId].disp;
}

// Parse an extended id such as 'Ebm7', 'F#sus4', 'Adim' into (root, quality).
export function parseChordId(id) {
  for (const root of ROOTS) {
    if (!id.startsWith(root.id)) continue;
    const suffix = id.slice(root.id.length);
    for (const [qid, q] of Object.entries(CHORD_QUALITIES)) {
      if (q.suffix === suffix) return { rootId: root.id, qualityId: qid };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Fingering assignment: tries no-barre and barre variants, keeps the easiest.
// ---------------------------------------------------------------------------
function fingerNoBarre(frets) {
  const idx = [];
  for (let i = 0; i < 6; i++) if (frets[i] > 0) idx.push(i);
  if (idx.length > 4) return null;
  idx.sort((a, b) => frets[a] - frets[b] || a - b);
  const fingers = frets.map((f) => (f < 0 ? -1 : 0));
  idx.forEach((s, k) => { fingers[s] = k + 1; });
  return { fingers, barre: 0, span: null, used: idx.length };
}

function fingerWithBarre(frets, barreFret) {
  const barreIdx = [];
  for (let i = 0; i < 6; i++) if (frets[i] === barreFret) barreIdx.push(i);
  if (barreIdx.length < 2) return null;
  const i0 = barreIdx[0], i1 = barreIdx[barreIdx.length - 1];
  // A barre across i0..i1 must not cross an open or muted string.
  for (let i = i0; i <= i1; i++) if (frets[i] <= 0) return null;
  const others = [];
  for (let i = 0; i < 6; i++) if (frets[i] > 0 && frets[i] !== barreFret) others.push(i);
  if (others.length > 3) return null;
  // Classic barre shapes keep the other fingers above the barre fret.
  if (others.some((s) => frets[s] < barreFret)) return null;
  others.sort((a, b) => frets[a] - frets[b] || a - b);
  const fingers = frets.map((f) => (f < 0 ? -1 : 0));
  for (let i = i0; i <= i1; i++) if (frets[i] === barreFret) fingers[i] = 1;
  others.forEach((s, k) => { fingers[s] = k + 2; });
  return { fingers, barre: barreFret, span: [i0, i1], used: 1 + others.length };
}

function assignFingers(frets) {
  let best = fingerNoBarre(frets);
  const seen = new Set();
  for (let i = 0; i < 6; i++) {
    const f = frets[i];
    if (f > 0 && !seen.has(f)) {
      seen.add(f);
      const cand = fingerWithBarre(frets, f);
      if (!cand) continue;
      // A one-finger barre across only two strings is awkward; use it only
      // when four separate fingers are not enough.
      let barreCount = 0;
      for (let k = 0; k < 6; k++) if (frets[k] === f) barreCount++;
      if (best && barreCount < 3) continue;
      if (!best || cand.used < best.used || (cand.used === best.used && cand.barre < best.barre)) best = cand;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Voicing search: movable jazz-style shapes — no open strings, root in the
// bass, contiguous strings, all chord tones (the fifth may be omitted in
// ninth chords), fret span ≤ 3 (four frets inclusive, within a normal hand).
// Returns several shapes at different neck positions so the player can pick
// the most comfortable one; index 0 is the default (best-scored) shape.
// ---------------------------------------------------------------------------
function collectVoicings(rootPc, quality) {
  const pcs = quality.intervals.map((iv) => (rootPc + iv) % 12);
  const pcsWithDegree = quality.intervals.map((iv, k) => ({ pc: (rootPc + iv) % 12, deg: parseInt(quality.degrees[k].replace(/[^\d]/g, ''), 10) }));
  const optionalPc = quality.omitFifth ? pcsWithDegree.find((p) => p.deg === 5)?.pc : null;
  const required = [...new Set(pcs.filter((pc) => pc !== optionalPc))];
  const allPcs = new Set(pcs);
  const found = [];
  const seen = new Set();

  for (let b = 0; b <= 3; b++) {
    for (let fb = 1; fb <= MAX_FRET; fb++) {
      if ((OPEN_PC[b] + fb) % 12 !== rootPc) continue;
      // strings below the bass are muted; choose the last sounding string
      for (let e = b + 3; e <= 5; e++) {
        const count = e - b + 1;
        const frets = [-1, -1, -1, -1, -1, -1];
        frets[b] = fb;
        const cands = [];
        for (let s = b + 1; s <= e; s++) {
          const list = [];
          // movable shapes only: no open strings
          for (let f = 1; f <= MAX_FRET; f++) {
            if (allPcs.has((OPEN_PC[s] + f) % 12)) list.push(f);
          }
          cands.push(list);
        }
        const rec = (k, minF, maxF) => {
          if (k === cands.length) {
            const set = new Set();
            for (let s = b; s <= e; s++) set.add((OPEN_PC[s] + frets[s]) % 12);
            for (const req of required) if (!set.has(req)) return;
            const span = maxF - minF;
            if (span > MAX_SPAN - 1) return; // difference of 3 frets = 4 frets inclusive
            const key = frets.join(',');
            if (seen.has(key)) return;
            seen.add(key);
            const fa = assignFingers(frets);
            if (!fa) return;
            let score = 0;
            // jazz shell voicings favour four-string grips
            score += count === 4 ? 30 : count === 5 ? 12 : -22;
            score -= fb * 2.5;
            score -= (b === 1 ? 0 : b === 0 ? 2 : b === 2 ? 10 : 22);
            // strongly prefer a 3-fret reach (span ≤ 2); 4 frets (span 3) only as a fallback
            score += (span <= 0 ? 24 : span === 1 ? 20 : span === 2 ? 16 : -90);
            score -= (fa.used || 0) * 2;
            score -= fa.barre ? 6 : 0;
            let fsum = 0, fmax = 0;
            for (let s = b; s <= e; s++) {
              const f = frets[s];
              fsum += f;
              fmax = Math.max(fmax, f);
            }
            score -= fsum * 0.6;
            score -= fmax * 1.4;
            if (optionalPc !== null && !set.has(optionalPc)) score -= 16;
            let rootCount = 0;
            for (let s = b; s <= e; s++) if ((OPEN_PC[s] + frets[s]) % 12 === rootPc) rootCount++;
            score += (rootCount - 1) * 4;
            // prefer shapes whose top string carries the 3rd/7th/9th (jazz colour tones)
            const topPc = (OPEN_PC[e] + frets[e]) % 12;
            const colour = pcsWithDegree.filter((p) => [3, 7, 9].includes(p.deg) || p.deg === 4 || p.deg === 2 || p.deg === 6).map((p) => p.pc);
            if (colour.includes(topPc)) score += 4;
            found.push({
              frets: frets.slice(), fingers: fa.fingers, barre: fa.barre, barreSpan: fa.span,
              score, minFret: minF, maxFret: maxF, bassString: b, strings: count,
            });
            return;
          }
          const s = b + 1 + k;
          for (const f of cands[k]) {
            frets[s] = f;
            const nMin = Math.min(minF, f);
            const nMax = Math.max(maxF, f);
            if (nMax - nMin > MAX_SPAN - 1) continue;
            rec(k + 1, nMin, nMax);
          }
        };
        rec(0, fb, fb);
      }
    }
  }

  found.sort((a, b2) => b2.score - a.score);
  if (!found.length) return [];
  // Default = best-scored shape. Alternatives = best shape at each distinct
  // hand position (lowest fret), so the selector offers real position choices.
  const picked = [found[0]];
  const usedPos = new Set([found[0].minFret]);
  for (const c of found) {
    if (picked.length >= 5) break;
    if (usedPos.has(c.minFret)) continue;
    usedPos.add(c.minFret);
    picked.push(c);
  }
  // If the chord only lives at one position, allow a different grip at the same position.
  if (picked.length === 1) {
    for (const c of found) {
      if (picked.length >= 3) break;
      if (picked.some((p) => p.frets.join(',') === c.frets.join(','))) continue;
      picked.push(c);
    }
  }
  return picked.map(({ frets, fingers, barre, barreSpan, minFret, maxFret }) => ({
    frets, fingers, barre, barreSpan, minFret, maxFret,
  }));
}

const voicingCache = new Map();

function getVoicings(rootId, qualityId) {
  const root = ROOT_BY_ID[rootId];
  const q = CHORD_QUALITIES[qualityId];
  if (!root || !q) return [];
  const id = rootId + q.suffix;
  if (!voicingCache.has(id)) voicingCache.set(id, collectVoicings(root.pc, q));
  return voicingCache.get(id);
}

export function generatedVoicings(rootId, qualityId) {
  return getVoicings(rootId, qualityId).slice();
}

function findVoicing(rootPc, quality) {
  // legacy single-voicing entry point retained for debug helpers
  for (const root of ROOTS) {
    if (root.pc === rootPc) {
      for (const [qid, q] of Object.entries(CHORD_QUALITIES)) {
        if (q === quality) return getVoicings(root.id, qid)[0] || null;
      }
    }
  }
  return null;
}

export function generatedChord(rootId, qualityId) {
  const root = ROOT_BY_ID[rootId];
  const q = CHORD_QUALITIES[qualityId];
  if (!root || !q) return null;
  const id = rootId + q.suffix;
  if (chordCache.has(id)) return chordCache.get(id);
  const voicings = getVoicings(rootId, qualityId);
  const v = voicings[0] || null;
  const chord = {
    id,
    name: chordDisplayName(rootId, qualityId),
    root: rootId,
    rootPc: root.pc,
    quality: qualityId,
    direction: q.direction,
    generated: true,
    intervals: q.intervals.slice(),
    degrees: q.degrees.slice(),
    formula: q.degrees.join('–'),
    tones: chordTones(rootId, qualityId),
    voicings,
    frets: v ? v.frets : [],
    fingers: v ? v.fingers : [],
    barre: v ? v.barre : 0,
    barreSpan: v ? v.barreSpan : null,
    bassString: v ? v.frets.findIndex((f) => f >= 0) : -1,
  };
  chordCache.set(id, chord);
  return chord;
}
const chordCache = new Map();

// Light-weight chord meta for chips/tabs (no voicing search until selected).
export function chordMeta(rootId, qualityId) {
  const q = CHORD_QUALITIES[qualityId];
  const id = rootId + q.suffix;
  return {
    id,
    name: chordDisplayName(rootId, qualityId),
    root: rootId,
    quality: qualityId,
    direction: q.direction,
    generated: true,
    formula: q.degrees.join('–'),
    tones: chordTones(rootId, qualityId),
  };
}

export function chordsForDirection(rootId, directionId) {
  const dir = CHORD_DIRECTIONS.find((d) => d.id === directionId);
  if (!dir || !ROOT_BY_ID[rootId]) return [];
  return dir.qualities.map((qid) => chordMeta(rootId, qid));
}

// Expose generator internals for tests/debug.
export function debugVoicing(rootId, qualityId) {
  return getVoicings(rootId, qualityId)[0] || null;
}

export function rootPc(rootId) {
  return ROOT_BY_ID[rootId] ? ROOT_BY_ID[rootId].pc : null;
}
export { ROOT_BY_ID };


// Russian theory labels (used by ru.js and as the default fallback).
export const DIRECTION_TEXT = {
  triad:   { label: 'Трезвучия', tip: 'Основа аккорда: мажор, минор, уменьшенное трезвучие' },
  seventh: { label: 'Септаккорды', tip: 'К трезвучию добавляется септима: maj7, m7, 7, m7♭5, dim7' },
  ninth:   { label: 'Нонаккорды', tip: 'Септаккорд с ноной (9-й ступенью): maj9, m9, 9' },
  add:     { label: 'С надстройками', tip: 'Трезвучие с добавленной ступенью: add9, 6, m6' },
  sus:     { label: 'С заменами (sus)', tip: 'Терция заменена секундой или квартой: sus2, sus4, 7sus4' },
};

export const QUALITY_TEXT = {
  maj:      { title: 'Мажорное трезвучие', desc: 'Основа мажора: большая терция и чистая квинта. Светлое, устойчивое звучание — точка опоры тональности.' },
  min:      { title: 'Минорное трезвучие', desc: 'Малая терция вместо большой даёт мягкое, сумрачное звучание — основа минорных тональностей.' },
  dim:      { title: 'Уменьшенное трезвучие', desc: 'Две малые терции: неустойчиво и напряжённо, тянет разрешиться в соседний аккорд.' },
  maj7:     { title: 'Большой мажорный септаккорд', desc: 'К мажорному трезвучию добавляется большая септима: мягко, мечтательно, «джазово», без резкого разрешения.' },
  min7:     { title: 'Малый минорный септаккорд', desc: 'Минорное трезвучие с малой септимой — главный аккорд джазовой субдоминанты и минорных баллад.' },
  dom7:     { title: 'Малый мажорный септаккорд (доминантсептаккорд)', desc: 'Мажорное трезвучие с малой септимой: активное напряжение, которое просит разрешения в тонику.' },
  m7b5:     { title: 'Малый вводный септаккорд (полууменьшенный)', desc: 'Минорное трезвучие с малой септимой и пониженной квинтой; типичная ii ступень в миноре.' },
  dim7:     { title: 'Уменьшенный септаккорд', desc: 'Уменьшенное трезвучие с уменьшённой септимой: максимально неустойчивое, «тревожное» звучание.' },
  maj9:     { title: 'Большой мажорный нонаккорд', desc: 'Maj7 с добавленной ноной (9-й ступенью): воздушно, светло, современно.' },
  min9:     { title: 'Малый минорный нонаккорд', desc: 'Min7 с ноной: густое, меланхоличное звучание — любимая краска соула и джаза.' },
  dom9:     { title: 'Малый мажорный нонаккорд (доминантнонаккорд)', desc: 'Доминантсептаккорд с ноной: плотно, блюзово, яркая доминанта.' },
  add9:     { title: 'Аккорд с добавленной ноной (add9)', desc: 'Трезвучие с добавленной 9-й ступенью без септимы: звонко и современно, часто в поп- и рок-балладах.' },
  six:      { title: 'Мажорный секстаккорд (6)', desc: 'Мажорное трезвучие с большой секстой — мягкая, «улыбчивая» краска джаза и раннего рока.' },
  min6:     { title: 'Минорный секстаккорд (m6)', desc: 'Минорное трезвучие с большой секстой: нежно, с оттенком тоски; типичная субдоминанта.' },
  sus2:     { title: 'Аккорд с секундой (sus2)', desc: 'Терция заменена секундой: открытое, прозрачное звучание без мажоро-минорной окраски.' },
  sus4:     { title: 'Аккорд с квартой (sus4)', desc: 'Терция заменена квартой: неустойчиво, вопросительно, разрешается в трезвучие.' },
  dom7sus4: { title: 'Доминантсептаккорд с квартой (7sus4)', desc: 'Sus4 с малой септимой: мягкая доминанта, характерная для соула и фолка.' },
};

// Well-known pieces to hear each quality / basic chord in context.
// Song titles are proper nouns and stay the same in both languages.
export const QUALITY_EXAMPLES = {
  maj:      ['Let It Be — The Beatles', 'Knockin\' on Heaven\'s Door — Bob Dylan'],
  min:      ['House of the Rising Sun — The Animals', 'Nothing Else Matters — Metallica'],
  dim:      ['Blue Jay Way — The Beatles', 'Till There Was You — The Beatles'],
  maj7:     ['Don\'t Know Why — Norah Jones', 'Just the Two of Us — Bill Withers'],
  min7:     ['So What — Miles Davis', 'Oye Como Va — Santana'],
  dom7:     ['Sweet Home Chicago — blues standard', 'Hound Dog — Elvis Presley'],
  m7b5:     ['Blue Bossa — Kenny Dorham', 'Autumn Leaves — jazz standard'],
  dim7:     ['The Entertainer — Scott Joplin', 'Blue Drag — Django Reinhardt'],
  maj9:     ['Maiden Voyage — Herbie Hancock', 'You Are the Sunshine of My Life — Stevie Wonder'],
  min9:     ['So What — Miles Davis', 'Superstition — Stevie Wonder'],
  dom9:     ['Signed, Sealed, Delivered — Stevie Wonder', 'Hallelujah I Love Her So — Ray Charles'],
  add9:     ['Every Breath You Take — The Police', 'Message in a Bottle — The Police'],
  six:      ['Hey Jude — The Beatles', 'Raindrops Keep Fallin\' on My Head — B. J. Thomas'],
  min6:     ['James Bond Theme — Monty Norman', 'Stray Cat Strut — The Brian Setzer Orchestra'],
  sus2:     ['Under the Bridge — Red Hot Chili Peppers', 'Message in a Bottle — The Police'],
  sus4:     ['Pinball Wizard — The Who', 'A Hard Day\'s Night — The Beatles'],
  dom7sus4: ['Oye Como Va — Santana', 'You Can\'t Hurry Love — The Supremes'],
};

export const BASIC_EXAMPLES = {
  Am: ['House of the Rising Sun — The Animals', 'Stairway to Heaven — Led Zeppelin'],
  Em: ['Nothing Else Matters — Metallica', 'Knockin\' on Heaven\'s Door — Bob Dylan'],
  C:  ['Let It Be — The Beatles', 'Imagine — John Lennon'],
  G:  ['Knockin\' on Heaven\'s Door — Bob Dylan', 'Sweet Child o\' Mine — Guns N\' Roses'],
  D:  ['Hotel California — Eagles', 'Hey Jude — The Beatles'],
  Dm: ['Romanza — Spanish guitar classic', 'Stairway to Heaven — Led Zeppelin'],
  E:  ['La Bamba — Ritchie Valens', 'Wild Thing — The Troggs'],
  A:  ['Free Fallin\' — Tom Petty', 'Hotel California — Eagles'],
  F:  ['Hey Jude — The Beatles', 'Yesterday — The Beatles'],
};

export const TONIC_NAMES = {
  ru: { C: 'До', Db: 'Ре♭', D: 'Ре', Eb: 'Ми♭', E: 'Ми', F: 'Фа', 'F#': 'Фа♯', G: 'Соль', Ab: 'Ля♭', A: 'Ля', Bb: 'Си♭', B: 'Си' },
};

export const TUNING_PCS = OPEN_PC;
export const TUNING_MIDI = OPEN_MIDI;
