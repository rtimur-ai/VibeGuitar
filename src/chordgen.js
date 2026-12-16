// Music-theory foundation for the chord system: twelve tonics, the complete
// catalogue of chord qualities grouped into families, and an automatic guitar
// voicing finder (standard tuning) that produces an open-string shape when one
// exists plus several closed, movable shapes at different neck positions.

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

// The chord system is a 3-level filter:
//   1) tonic (ROOTS)
//   2) category — major / minor / diminished / augmented
//   3) function — sevenths / ninths / altered tones / other jazz chords
// Every quality belongs to exactly one category and one function, so each
// chord appears in the list once (no duplicated columns).
export const CHORD_CATEGORIES = [
  // ordered simple → rich so the chord chips read like a chord dictionary
  { id: 'major',      qualities: ['maj', 'six', 'add9', 'sus2', 'sus4', 'maj7', 'dom7', 'dom7sus4', 'maj9', 'dom9', 'dom7b5', 'dom7b9', 'dom7s9', 'dom7s11', 'maj11', 'dom11', 'maj13', 'dom13'] },
  { id: 'minor',      qualities: ['min', 'min6', 'min7', 'minMaj7', 'min9', 'min11', 'min13'] },
  { id: 'diminished', qualities: ['dim', 'dim7', 'm7b5'] },
  { id: 'augmented',  qualities: ['aug', 'aug7'] },
];

export const CHORD_FUNCTIONS = [
  { id: 'seventh', qualities: ['maj7', 'dom7', 'min7', 'dim7'] },
  { id: 'ninth',   qualities: ['maj9', 'dom9', 'min9'] },
  { id: 'altered', qualities: ['m7b5', 'minMaj7', 'aug7', 'dom7b5', 'dom7b9', 'dom7s9', 'dom7s11'] },
  { id: 'other',   qualities: ['maj', 'min', 'dim', 'aug', 'six', 'min6', 'add9', 'sus2', 'sus4', 'dom7sus4', 'maj11', 'dom11', 'min11', 'maj13', 'dom13', 'min13'] },
];

// quality: intervals in semitones from the tonic (9th = 14, 11th = 17, 13th = 21,
// ♭9 = 13, ♯9 = 15, ♯11 = 18), degrees for the interval formula, suffix for the
// chord id, category/function for the filters, optionalDegrees for tones a
// compact guitar voicing may omit (fifth in 9/11/13/altered dominants).
export const CHORD_QUALITIES = {
  maj:      { suffix: '',      disp: '',       category: 'major',      function: 'other',   intervals: [0, 4, 7],              degrees: ['1', '3', '5'],                       optionalDegrees: [] },
  min:      { suffix: 'm',     disp: 'm',      category: 'minor',      function: 'other',   intervals: [0, 3, 7],              degrees: ['1', '♭3', '5'],                     optionalDegrees: [] },
  dim:      { suffix: 'dim',   disp: 'dim',    category: 'diminished', function: 'other',   intervals: [0, 3, 6],              degrees: ['1', '♭3', '♭5'],                    optionalDegrees: [] },
  aug:      { suffix: 'aug',   disp: 'aug',    category: 'augmented',  function: 'other',   intervals: [0, 4, 8],              degrees: ['1', '3', '♯5'],                     optionalDegrees: [] },
  maj7:     { suffix: 'maj7',  disp: 'maj7',   category: 'major',      function: 'seventh', intervals: [0, 4, 7, 11],          degrees: ['1', '3', '5', '7'],                 optionalDegrees: [] },
  min7:     { suffix: 'm7',    disp: 'm7',     category: 'minor',      function: 'seventh', intervals: [0, 3, 7, 10],          degrees: ['1', '♭3', '5', '♭7'],               optionalDegrees: [] },
  dom7:     { suffix: '7',     disp: '7',      category: 'major',      function: 'seventh', intervals: [0, 4, 7, 10],          degrees: ['1', '3', '5', '♭7'],                optionalDegrees: [] },
  m7b5:     { suffix: 'm7b5',  disp: 'm7♭5',   category: 'diminished', function: 'altered', intervals: [0, 3, 6, 10],          degrees: ['1', '♭3', '♭5', '♭7'],              optionalDegrees: [] },
  dim7:     { suffix: 'dim7',  disp: 'dim7',   category: 'diminished', function: 'seventh', intervals: [0, 3, 6, 9],           degrees: ['1', '♭3', '♭5', '♭♭7'],             optionalDegrees: [] },
  minMaj7:  { suffix: 'mMaj7', disp: 'mMaj7',  category: 'minor',      function: 'altered', intervals: [0, 3, 7, 11],          degrees: ['1', '♭3', '5', '7'],                 optionalDegrees: [] },
  aug7:     { suffix: '7#5',   disp: '7♯5',    category: 'augmented',  function: 'altered', intervals: [0, 4, 8, 10],          degrees: ['1', '3', '♯5', '♭7'],               optionalDegrees: [] },
  maj9:     { suffix: 'maj9',  disp: 'maj9',   category: 'major',      function: 'ninth',   intervals: [0, 4, 7, 11, 14],      degrees: ['1', '3', '5', '7', '9'],             optionalDegrees: [5] },
  min9:     { suffix: 'm9',    disp: 'm9',     category: 'minor',      function: 'ninth',   intervals: [0, 3, 7, 10, 14],      degrees: ['1', '♭3', '5', '♭7', '9'],          optionalDegrees: [5] },
  dom9:     { suffix: '9',     disp: '9',      category: 'major',      function: 'ninth',   intervals: [0, 4, 7, 10, 14],      degrees: ['1', '3', '5', '♭7', '9'],           optionalDegrees: [5] },
  add9:     { suffix: 'add9',  disp: 'add9',   category: 'major',      function: 'other',   intervals: [0, 4, 7, 14],          degrees: ['1', '3', '5', '9'],                 optionalDegrees: [] },
  six:      { suffix: '6',     disp: '6',      category: 'major',      function: 'other',   intervals: [0, 4, 7, 9],           degrees: ['1', '3', '5', '6'],                 optionalDegrees: [] },
  min6:     { suffix: 'm6',    disp: 'm6',     category: 'minor',      function: 'other',   intervals: [0, 3, 7, 9],           degrees: ['1', '♭3', '5', '6'],                optionalDegrees: [] },
  sus2:     { suffix: 'sus2',  disp: 'sus2',   category: 'major',      function: 'other',   intervals: [0, 2, 7],              degrees: ['1', '2', '5'],                      optionalDegrees: [] },
  sus4:     { suffix: 'sus4',  disp: 'sus4',   category: 'major',      function: 'other',   intervals: [0, 5, 7],              degrees: ['1', '4', '5'],                      optionalDegrees: [] },
  dom7sus4: { suffix: '7sus4', disp: '7sus4',  category: 'major',      function: 'other',   intervals: [0, 5, 7, 10],          degrees: ['1', '4', '5', '♭7'],                optionalDegrees: [] },
  maj11:    { suffix: 'maj11', disp: 'maj11',  category: 'major',      function: 'other',   intervals: [0, 4, 7, 11, 14, 17],  degrees: ['1', '3', '5', '7', '9', '11'],      optionalDegrees: [5, 9] },
  dom11:    { suffix: '11',    disp: '11',     category: 'major',      function: 'other',   intervals: [0, 4, 7, 10, 14, 17],  degrees: ['1', '3', '5', '♭7', '9', '11'],     optionalDegrees: [5, 9] },
  min11:    { suffix: 'm11',   disp: 'm11',    category: 'minor',      function: 'other',   intervals: [0, 3, 7, 10, 14, 17],  degrees: ['1', '♭3', '5', '♭7', '9', '11'],    optionalDegrees: [5, 9] },
  maj13:    { suffix: 'maj13', disp: 'maj13',  category: 'major',      function: 'other',   intervals: [0, 4, 7, 11, 14, 17, 21], degrees: ['1', '3', '5', '7', '9', '11', '13'], optionalDegrees: [5, 9, 11] },
  dom13:    { suffix: '13',    disp: '13',     category: 'major',      function: 'other',   intervals: [0, 4, 7, 10, 14, 17, 21], degrees: ['1', '3', '5', '♭7', '9', '11', '13'], optionalDegrees: [5, 9, 11] },
  min13:    { suffix: 'm13',   disp: 'm13',    category: 'minor',      function: 'other',   intervals: [0, 3, 7, 10, 14, 17, 21], degrees: ['1', '♭3', '5', '♭7', '9', '11', '13'], optionalDegrees: [5, 9, 11] },
  dom7b5:   { suffix: '7b5',   disp: '7♭5',    category: 'major',      function: 'altered', intervals: [0, 4, 6, 10],          degrees: ['1', '3', '♭5', '♭7'],               optionalDegrees: [] },
  dom7b9:   { suffix: '7b9',   disp: '7♭9',    category: 'major',      function: 'altered', intervals: [0, 4, 7, 10, 13],      degrees: ['1', '3', '5', '♭7', '♭9'],          optionalDegrees: [5] },
  dom7s9:   { suffix: '7#9',   disp: '7♯9',    category: 'major',      function: 'altered', intervals: [0, 4, 7, 10, 15],      degrees: ['1', '3', '5', '♭7', '♯9'],          optionalDegrees: [5] },
  dom7s11:  { suffix: '7#11',  disp: '7♯11',   category: 'major',      function: 'altered', intervals: [0, 4, 7, 10, 18],      degrees: ['1', '3', '5', '♭7', '♯11'],         optionalDegrees: [5] },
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
  const alter = ((targetPc - LETTER_PC[li] + 6) % 12 + 12) % 12 - 6;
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

// Score every library chord that can describe the sounding pitch classes.
// The notes must be a subset of the chord's tones, the root and every
// non-optional degree must be present (the perfect fifth may also be left out
// of seventh/extended voicings, as is common on the guitar). Each candidate
// carries the degrees the voicing leaves out so the UI can explain partial
// grips (e.g. B-D-E-A reads as E7sus4, with Bm11 a close alternative that
// lacks its fifth and ninth).
function matchCandidates(observed, bassPc, basicIds) {
  const candidates = [];
  let qi = 0;
  for (const [qid, q] of Object.entries(CHORD_QUALITIES)) {
    qi++;
    const optDeg = new Set(q.optionalDegrees || []);
    const degNums = q.degrees.map((d) => parseInt(String(d).replace(/[^\d]/g, ''), 10) || 1);
    const ivMods = q.intervals.map((iv) => ((iv % 12) + 12) % 12);
    for (const root of ROOTS) {
      if (!observed.has(root.pc)) continue;
      const allPcs = new Set(ivMods.map((iv) => (root.pc + iv) % 12));
      let foreign = false;
      for (const pc of observed) if (!allPcs.has(pc)) { foreign = true; break; }
      if (foreign) continue;
      let requiredOk = true;
      const missing = [];
      for (let k = 0; k < ivMods.length; k++) {
        const iv = ivMods[k];
        const pc = (root.pc + iv) % 12;
        // the fifth is commonly dropped from seventh/extended shapes (shells)
        const fifthOptional = iv === 7 && q.intervals.length >= 4;
        const optional = optDeg.has(degNums[k]) || fifthOptional;
        if (observed.has(pc)) continue;
        if (!optional) { requiredOk = false; break; }
        missing.push({ degree: q.degrees[k], tone: spellInterval(root, q.intervals[k], q.degrees[k]) });
      }
      if (!requiredOk) continue;
      let score = 0;
      const exact = observed.size === allPcs.size;
      if (exact) score += 100;
      let presentCount = 0;
      for (const pc of allPcs) if (observed.has(pc)) presentCount++;
      score += presentCount * 4;
      score -= q.intervals.length * 5;
      if (bassPc === root.pc) score += 30;
      const id = root.id + q.suffix;
      if (basicIds && basicIds.has(id)) score += 15;
      score -= qi * 0.01;
      candidates.push({
        id,
        rootId: root.id,
        qualityId: qid,
        rootPc: root.pc,
        name: chordDisplayName(root.id, qid),
        score,
        exact,
        bassIsRoot: bassPc === root.pc,
        missingDegrees: missing,
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export function recognizeChord(frets, opts = {}) {
  const res = recognizeChordVariants(frets, opts);
  return res ? res.best : null;
}

// All plausible readings of a voicing: `best` is the primary match (same
// result as the old recognizeChord) and `alternatives` lists other library
// chords that also contain every sounding note, with the degrees they omit.
export function recognizeChordVariants(frets, opts = {}) {
  if (!Array.isArray(frets) || frets.length !== 6) return null;
  const observed = new Set();
  let bassPc = null;
  for (let i = 0; i < 6; i++) {
    const f = frets[i];
    if (typeof f !== 'number' || !Number.isFinite(f) || f < 0) continue;
    const pc = (OPEN_PC[i] + Math.round(f)) % 12;
    observed.add(pc);
    if (bassPc === null) bassPc = pc;
  }
  if (!observed.size) return null;
  const candidates = matchCandidates(observed, bassPc, opts.basicIds || null);
  if (!candidates.length) return null;
  const best = candidates[0];
  const alternatives = candidates.slice(1, 1 + (opts.maxAlternatives ?? 5));
  return { best, alternatives, candidates };
}

// Parse an extended id such as 'Ebm7', 'F#sus4', 'Adim', 'C7#5' into (root, quality).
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

export function assignFingers(frets) {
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

function voicingMeta(frets, minFret, maxFret) {
  const open = frets.some((f) => f === 0);
  return { open, kind: open ? 'open' : 'closed', minFret, maxFret };
}

function qualityPcInfo(rootPc, quality) {
  const pcsWithDegree = quality.intervals.map((iv, k) => ({
    pc: (rootPc + iv) % 12,
    deg: parseInt(quality.degrees[k].replace(/[^\d]/g, ''), 10),
  }));
  const optionalDegrees = new Set(quality.optionalDegrees || []);
  const optionalPcs = new Set(pcsWithDegree.filter((p) => optionalDegrees.has(p.deg)).map((p) => p.pc));
  const pcs = pcsWithDegree.map((p) => p.pc);
  const required = [...new Set(pcs.filter((pc) => !optionalPcs.has(pc)))];
  return { pcs, pcsWithDegree, optionalPcs, required, allPcs: new Set(pcs) };
}

// ---------------------------------------------------------------------------
// Closed voicing search: movable jazz-style shapes — no open strings, root in
// the bass, contiguous strings, all required chord tones (optional extensions
// may be omitted), fret span ≤ 3 (four frets inclusive). Returns several shapes
// at different neck positions; index 0 is the best-scored default.
// ---------------------------------------------------------------------------
function collectClosedVoicings(rootPc, quality) {
  const { pcsWithDegree, optionalPcs, required, allPcs } = qualityPcInfo(rootPc, quality);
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
            if (optionalPcs.size) {
              let optCount = 0;
              for (const opc of optionalPcs) if (set.has(opc)) optCount++;
              score += optCount * 4 - 6;
            }
            let rootCount = 0;
            for (let s = b; s <= e; s++) if ((OPEN_PC[s] + frets[s]) % 12 === rootPc) rootCount++;
            score += (rootCount - 1) * 4;
            // prefer shapes whose top string carries the 3rd/7th/9th/11th/13th colour tones
            const topPc = (OPEN_PC[e] + frets[e]) % 12;
            const colour = pcsWithDegree.filter((p) => [2, 3, 4, 6, 7, 9, 11, 13].includes(p.deg)).map((p) => p.pc);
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
    frets, fingers, barre, barreSpan, ...voicingMeta(frets, minFret, maxFret),
  }));
}

// ---------------------------------------------------------------------------
// Open-string voicing search: first-position shapes that let at least one
// string ring open. Bass prefers the root (inversions are allowed when the
// root is impossible with open strings), strings sound contiguously, every
// required chord tone is present, and the fretted reach stays within 4 frets.
// ---------------------------------------------------------------------------
function collectOpenVoicing(rootPc, quality) {
  const { pcsWithDegree, optionalPcs, required, allPcs } = qualityPcInfo(rootPc, quality);
  const found = [];

  for (let b = 0; b <= 4; b++) {
    for (let e = b + 1; e <= 5; e++) {
      const count = e - b + 1;
      const cands = [];
      for (let s = b; s <= e; s++) {
        const list = [];
        for (let f = 0; f <= 4; f++) {
          if (allPcs.has((OPEN_PC[s] + f) % 12)) list.push(f);
        }
        if (!list.length) { cands.length = 0; break; }
        cands.push(list);
      }
      if (cands.length !== count) continue;
      const frets = [-1, -1, -1, -1, -1, -1];
      const rec = (k, minF, maxF, hasOpen, fsum) => {
        if (k === count) {
          if (!hasOpen) return;
          const set = new Set();
          for (let s = b; s <= e; s++) set.add((OPEN_PC[s] + frets[s]) % 12);
          for (const req of required) if (!set.has(req)) return;
          const fa = assignFingers(frets);
          if (!fa) return;
          const bassPc = (OPEN_PC[b] + frets[b]) % 12;
          let openCount = 0;
          for (let s = b; s <= e; s++) if (frets[s] === 0) openCount++;
          let score = 0;
          if (bassPc === rootPc) score += 140;
          else score += 8;
          score += openCount * 10;
          score += count === 6 ? 14 : count === 5 ? 16 : count === 4 ? 12 : -18;
          score -= fsum * 1.2;
          score -= (minF || 1) * 2;
          score -= (fa.used || 0) * 2;
          score -= fa.barre ? 6 : 0;
          score -= (b === 0 ? 0 : b === 1 ? 2 : b === 2 ? 4 : b === 3 ? 10 : 20);
          if (optionalPcs.size) {
            let optCount = 0;
            for (const opc of optionalPcs) if (set.has(opc)) optCount++;
            score += optCount * 2;
          }
          const topPc = (OPEN_PC[e] + frets[e]) % 12;
          const colour = pcsWithDegree.filter((p) => [2, 3, 4, 6, 7, 9, 11, 13].includes(p.deg)).map((p) => p.pc);
          if (colour.includes(topPc)) score += 4;
          found.push({
            frets: frets.slice(), fingers: fa.fingers, barre: fa.barre, barreSpan: fa.span,
            score, minFret: minF, maxFret: maxF, bassString: b, strings: count,
          });
          return;
        }
        const s = b + k;
        for (const f of cands[k]) {
          frets[s] = f;
          const nMin = f === 0 ? minF : Math.min(minF, f);
          const nMax = f === 0 ? maxF : Math.max(maxF, f);
          if (nMax >= 0 && nMax - nMin > 3) continue;
          rec(k + 1, nMin, nMax, hasOpen || f === 0, fsum + (f > 0 ? f : 0));
        }
        frets[s] = -1;
      };
      rec(0, 99, -99, false, 0);
    }
  }

  found.sort((a, b2) => b2.score - a.score);
  if (!found.length) return null;
  const c = found[0];
  return {
    frets: c.frets, fingers: c.fingers, barre: c.barre, barreSpan: c.barreSpan,
    ...voicingMeta(c.frets, c.minFret, c.maxFret),
  };
}

const voicingCache = new Map();

function getVoicings(rootId, qualityId) {
  const root = ROOT_BY_ID[rootId];
  const q = CHORD_QUALITIES[qualityId];
  if (!root || !q) return [];
  const id = rootId + q.suffix;
  if (!voicingCache.has(id)) {
    const open = collectOpenVoicing(root.pc, q);
    const closed = collectClosedVoicings(root.pc, q);
    if (open) {
      voicingCache.set(id, [open, ...closed]);
    } else {
      // No open-string tone belongs to this chord (e.g. Bb minor: Bb Db F
      // never matches E A D G B): lead with the lowest near-nut position.
      const list = closed.map((v) => ({ ...v, openFallback: true }));
      if (list.length > 1) {
        let low = 0;
        for (let i = 1; i < list.length; i++) if (list[i].minFret < list[low].minFret) low = i;
        if (low !== 0) [list[0], list[low]] = [list[low], list[0]];
      }
      voicingCache.set(id, list);
    }
  }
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
    category: q.category,
    function: q.function,
    direction: q.function,
    generated: true,
    intervals: q.intervals.slice(),
    degrees: q.degrees.slice(),
    formula: q.degrees.join('–'),
    tones: chordTones(rootId, qualityId),
    voicings,
    openAvailable: voicings.some((vv) => vv.open),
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
    category: q.category,
    function: q.function,
    direction: q.function,
    generated: true,
    formula: q.degrees.join('–'),
    tones: chordTones(rootId, qualityId),
  };
}

export function chordsForDirection(rootId, directionId) {
  // backwards-compatible alias: directionId is a category
  return qualitiesFor(rootId, directionId, null);
}

export function qualitiesForView(viewId) {
  const cat = CHORD_CATEGORIES.find((c) => c.id === viewId);
  if (cat) return cat.qualities.slice();
  const fn = CHORD_FUNCTIONS.find((f) => f.id === viewId);
  if (fn) return fn.qualities.slice();
  return [];
}

// Qualities of a tonic filtered by category and function (null = any).
export function qualitiesFor(rootId, categoryId, functionId) {
  if (!ROOT_BY_ID[rootId]) return [];
  const cat = !categoryId || categoryId === 'all' ? null : categoryId;
  const fn = !functionId || functionId === 'all' ? null : functionId;
  const list = cat
    ? (CHORD_CATEGORIES.find((c) => c.id === cat)?.qualities || [])
    : CHORD_CATEGORIES.flatMap((c) => c.qualities);
  return list.filter((qid) => CHORD_QUALITIES[qid] && (!fn || CHORD_QUALITIES[qid].function === fn));
}

export function chordsFor(rootId, categoryId, functionId) {
  return qualitiesFor(rootId, categoryId, functionId).map((qid) => chordMeta(rootId, qid));
}

export function bucketCounts(categoryId) {
  const out = {};
  for (const fn of CHORD_FUNCTIONS) out[fn.id] = 0;
  for (const [, q] of Object.entries(CHORD_QUALITIES)) {
    if (categoryId && q.category !== categoryId) continue;
    if (out[q.function] != null) out[q.function]++;
  }
  return out;
}

export function chordBucket(qualityId) {
  const q = CHORD_QUALITIES[qualityId];
  return q ? { category: q.category, function: q.function } : null;
}

// Expose generator internals for tests/debug.
export function debugVoicing(rootId, qualityId) {
  return getVoicings(rootId, qualityId)[0] || null;
}

export function rootPc(rootId) {
  return ROOT_BY_ID[rootId] ? ROOT_BY_ID[rootId].pc : null;
}
export { ROOT_BY_ID, OPEN_PC };


// Russian labels for the filter rows (ru.js uses them; en.js has its own).
export const CATEGORY_TEXT = {
  major:      { label: 'Мажорные',     tip: 'Аккорды с большой терцией: мажорные трезвучия, сексты, доминантсептаккорды и надстройки' },
  minor:      { label: 'Минорные',     tip: 'Аккорды с малой терцией: минорные трезвучия, септаккорды, нонаккорды' },
  diminished: { label: 'Уменьшенные',  tip: 'Уменьшенные и полууменьшенные: dim, dim7, m7♭5' },
  augmented:  { label: 'Увеличенные',  tip: 'Увеличенное трезвучие и доминантсептаккорд с повышенной квинтой' },
};

export const FUNCTION_TEXT = {
  seventh: { label: '7-аккорды',      tip: 'Септаккорды: maj7, m7, 7, dim7' },
  ninth:   { label: '9-аккорды',      tip: 'Нонаккорды: maj9, m9, 9' },
  altered: { label: 'С альтерациями', tip: 'С увеличенными и уменьшенными ступенями: 7♭5, 7♯5, 7♭9, 7♯9, 7♯11, m7♭5, mMaj7' },
  other:   { label: 'Остальные',      tip: 'Трезвучия, 6, add9, sus, 11 и 13 ступени — остальные джазовые аккорды' },
};

export const QUALITY_TEXT = {
  maj:      { title: 'Мажорное трезвучие', desc: 'Основа мажора: большая терция и чистая квинта. Светлое, устойчивое звучание — точка опоры тональности.' },
  min:      { title: 'Минорное трезвучие', desc: 'Малая терция вместо большой даёт мягкое, сумрачное звучание — основа минорных тональностей.' },
  dim:      { title: 'Уменьшенное трезвучие', desc: 'Две малые терции: неустойчиво и напряжённо, тянет разрешиться в соседний аккорд.' },
  aug:      { title: 'Увеличенное трезвучие', desc: 'Две большие терции: «плывущее», загадочное звучание без явной тоники.' },
  maj7:     { title: 'Большой мажорный септаккорд', desc: 'К мажорному трезвучию добавляется большая септима: мягко, мечтательно, «джазово», без резкого разрешения.' },
  min7:     { title: 'Малый минорный септаккорд', desc: 'Минорное трезвучие с малой септимой — главный аккорд джазовой субдоминанты и минорных баллад.' },
  dom7:     { title: 'Малый мажорный септаккорд (доминантсептаккорд)', desc: 'Мажорное трезвучие с малой септимой: активное напряжение, которое просит разрешения в тонику.' },
  m7b5:     { title: 'Малый вводный септаккорд (полууменьшенный)', desc: 'Минорное трезвучие с малой септимой и пониженной квинтой; типичная ii ступень в миноре.' },
  dim7:     { title: 'Уменьшенный септаккорд', desc: 'Уменьшенное трезвучие с уменьшённой септимой: максимально неустойчивое, «тревожное» звучание.' },
  minMaj7:  { title: 'Минорный септаккорд с большой септимой', desc: 'Минорное трезвучие с большой септимой: томительная, кинематографичная краска.' },
  aug7:     { title: 'Увеличенный септаккорд (7♯5)', desc: 'Доминантсептаккорд с повышенной квинтой: яркое напряжение, часто ведёт в минор.' },
  dom7b5:   { title: 'Доминантсептаккорд с пониженной квинтой (7♭5)', desc: 'Доминантсептаккорд с уменьшенной квинтой: «ломанная», напряжённая краска; часто ведёт в минор или используется в тритоновой замене.' },
  dom7b9:   { title: 'Доминантсептаккорд с пониженной ноной (7♭9)', desc: 'Доминантсептаккорд с малой ноной: тягучее, восточное напряжение — классическая доминанта в минор.' },
  dom7s9:   { title: 'Доминантсептаккорд с повышенной ноной (7♯9)', desc: 'Доминантсептаккорд с увеличенной ноной: «грязная», блюзовая и фанковая краска (аккорд Хендрикса).' },
  dom7s11:  { title: 'Доминантсептаккорд с повышенной ундецимой (7♯11)', desc: 'Доминантсептаккорд с лидийской ундецимой: яркий, воздушный джазовый звук — любимая альтерация доминанты.' },
  maj9:     { title: 'Большой мажорный нонаккорд', desc: 'Maj7 с добавленной ноной (9-й ступенью): воздушно, светло, современно.' },
  min9:     { title: 'Малый минорный нонаккорд', desc: 'Min7 с ноной: густое, меланхоличное звучание — любимая краска соула и джаза.' },
  dom9:     { title: 'Малый мажорный нонаккорд (доминантнонаккорд)', desc: 'Доминантсептаккорд с ноной: плотно, блюзово, яркая доминанта.' },
  add9:     { title: 'Аккорд с добавленной ноной (add9)', desc: 'Трезвучие с добавленной 9-й ступенью без септимы: звонко и современно, часто в поп- и рок-балладах.' },
  six:      { title: 'Мажорный секстаккорд (6)', desc: 'Мажорное трезвучие с большой секстой — мягкая, «улыбчивая» краска джаза и раннего рока.' },
  min6:     { title: 'Минорный секстаккорд (m6)', desc: 'Минорное трезвучие с большой секстой: нежно, с оттенком тоски; типичная субдоминанта.' },
  sus2:     { title: 'Аккорд с секундой (sus2)', desc: 'Терция заменена секундой: открытое, прозрачное звучание без мажоро-минорной окраски.' },
  sus4:     { title: 'Аккорд с квартой (sus4)', desc: 'Терция заменена квартой: неустойчиво, вопросительно, разрешается в трезвучие.' },
  dom7sus4: { title: 'Доминантсептаккорд с квартой (7sus4)', desc: 'Sus4 с малой септимой: мягкая доминанта, характерная для соула и фолка.' },
  maj11:    { title: 'Большой мажорный ундецимаккорд (maj11)', desc: 'Maj7 с ноной и ундецимой: широкое, открытое звучание; квинта и нона в аппликатуре могут опускаться.' },
  dom11:    { title: 'Доминантундецимаккорд (11)', desc: 'Доминантсептаккорд с ноной и ундецимой: плотная, блюзовая краска; терция и ундецима соседствуют в оболочке.' },
  min11:    { title: 'Малый минорный ундецимаккорд (m11)', desc: 'Min7 с ноной и ундецимой: мягкая, просторная субдоминанта соула и джаза.' },
  maj13:    { title: 'Большой мажорный терцдецимаккорд (maj13)', desc: 'Maj7 с ноной, ундецимой и терцдецимой: полный, сияющий аккорд; на гитаре играют оболочку с терцией и 13-й.' },
  dom13:    { title: 'Доминанттерцдецимаккорд (13)', desc: 'Доминантсептаккорд с 9, 11 и 13 ступенями: густая доминанта для блюза, фанка и джаза.' },
  min13:    { title: 'Малый минорный терцдецимаккорд (m13)', desc: 'Min7 с ноной, ундецимой и 13-й: бархатистая, тёмная краска современного джаза и соула.' },
};

// Well-known pieces to hear each quality / basic chord in context.
// Song titles are proper nouns and stay the same in both languages.
export const QUALITY_EXAMPLES = {
  maj:      ['Let It Be — The Beatles', 'Knockin\' on Heaven\'s Door — Bob Dylan'],
  min:      ['House of the Rising Sun — The Animals', 'Nothing Else Matters — Metallica'],
  dim:      ['Blue Jay Way — The Beatles', 'Till There Was You — The Beatles'],
  aug:      ['Oh! Darling — The Beatles', 'You Never Give Me Your Money — The Beatles'],
  maj7:     ['Don\'t Know Why — Norah Jones', 'Just the Two of Us — Bill Withers'],
  min7:     ['So What — Miles Davis', 'Oye Como Va — Santana'],
  dom7:     ['Sweet Home Chicago — blues standard', 'Hound Dog — Elvis Presley'],
  m7b5:     ['Blue Bossa — Kenny Dorham', 'Autumn Leaves — jazz standard'],
  dim7:     ['The Entertainer — Scott Joplin', 'Blue Drag — Django Reinhardt'],
  minMaj7:  ['Pink Panther Theme — Henry Mancini', 'Solitude — Duke Ellington'],
  aug7:     ['Purple Haze — Jimi Hendrix', 'Honey Pie — The Beatles'],
  dom7b5:   ['Blue Monk — Thelonious Monk', 'Take the A Train — Duke Ellington'],
  dom7b9:   ['Summertime — George Gershwin', 'Blue Bossa — Kenny Dorham'],
  dom7s9:   ['Purple Haze — Jimi Hendrix', 'Crosstown Traffic — Jimi Hendrix'],
  dom7s11:  ['So What — Miles Davis', 'Englishman in New York — Sting'],
  maj9:     ['Maiden Voyage — Herbie Hancock', 'You Are the Sunshine of My Life — Stevie Wonder'],
  min9:     ['So What — Miles Davis', 'Superstition — Stevie Wonder'],
  dom9:     ['Signed, Sealed, Delivered — Stevie Wonder', 'Hallelujah I Love Her So — Ray Charles'],
  add9:     ['Every Breath You Take — The Police', 'Message in a Bottle — The Police'],
  six:      ['Hey Jude — The Beatles', 'Raindrops Keep Fallin\' on My Head — B. J. Thomas'],
  min6:     ['James Bond Theme — Monty Norman', 'Stray Cat Strut — The Brian Setzer Orchestra'],
  sus2:     ['Under the Bridge — Red Hot Chili Peppers', 'Message in a Bottle — The Police'],
  sus4:     ['Pinball Wizard — The Who', 'A Hard Day\'s Night — The Beatles'],
  dom7sus4: ['Oye Como Va — Santana', 'You Can\'t Hurry Love — The Supremes'],
  maj11:    ['So What — Miles Davis', 'Maiden Voyage — Herbie Hancock'],
  dom11:    ['Cantaloupe Island — Herbie Hancock', 'Watermelon Man — Herbie Hancock'],
  min11:    ['Footprints — Wayne Shorter', 'Chameleon — Herbie Hancock'],
  maj13:    ['Misty — Erroll Garner', 'Just the Two of Us — Bill Withers'],
  dom13:    ['Superstition — Stevie Wonder', 'The Chicken — Jaco Pastorius'],
  min13:    ['Take Five — The Dave Brubeck Quartet', 'A Remark You Made — Weather Report'],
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
