import { parseChordId, generatedChord, generatedVoicings, chordMeta } from './chordgen.js';

// Chord library for standard tuning (E A D G B E, low E = string 0).
// frets[i]: fret for string i; 0 = open, -1 = muted.
// fingers[i]: 1 index, 2 middle, 3 ring, 4 little, 0 open, -1 muted.

export const CHORDS = [
  {
    id: 'Am', name: 'Am', type: 'basic', title: 'Ля минор', key: 'KeyA', keyLabel: 'A',
    frets: [-1, 0, 2, 2, 1, 0], fingers: [-1, 0, 2, 3, 1, 0],
    notes: 'A · C · E', bass: 'A, 5-я струна', mood: 'мягко, задумчиво',
    desc: 'Самый первый аккорд гитариста. Указательный палец — на 2-й струне (1-й лад), средний и безымянный — на 4-й и 3-й струнах (2-й лад). Шестая струна не играет: начинайте с пятой.',
    facts: [['Ноты', 'A C E'], ['Бас', 'A, 5-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'Em', name: 'Em', type: 'basic', title: 'Ми минор', key: 'KeyS', keyLabel: 'S',
    frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0],
    notes: 'E · G · B', bass: 'E, 6-я струна', mood: 'глубоко, открыто',
    desc: 'Самый лёгкий аккорд: всего два пальца на втором ладу — средний на 5-й струне и безымянный на 4-й. Все остальные струны открытые, поэтому звучит полно и объёмно.',
    facts: [['Ноты', 'E G B'], ['Бас', 'E, 6-я'], ['Пальцы', '2-3']],
  },
  {
    id: 'C', name: 'C', type: 'basic', title: 'До мажор', key: 'KeyD', keyLabel: 'D',
    frets: [-1, 3, 2, 0, 1, 0], fingers: [-1, 3, 2, 0, 1, 0],
    notes: 'C · E · G', bass: 'C, 5-я струна', mood: 'светло, празднично',
    desc: 'Указательный на 2-й струне (1-й лад), средний на 4-й (2-й лад), безымянный на 5-й (3-й лад). Шестая струна приглушена, открытая 3-я даёт светлую ноту G.',
    facts: [['Ноты', 'C E G'], ['Бас', 'C, 5-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'G', name: 'G', type: 'basic', title: 'Соль мажор', key: 'KeyF', keyLabel: 'F',
    frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3],
    notes: 'G · B · D', bass: 'G, 6-я струна', mood: 'широко, по-домашнему',
    desc: 'Указательный на 5-й струне (2-й лад), средний на 6-й (3-й лад), безымянный на 1-й (3-й лад). Четыре средние струны остаются открытыми — аккорд звучит особенно звонко.',
    facts: [['Ноты', 'G B D'], ['Бас', 'G, 6-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'D', name: 'D', type: 'basic', title: 'Ре мажор', key: 'KeyG', keyLabel: 'G',
    frets: [-1, -1, 0, 2, 3, 2], fingers: [-1, -1, 0, 1, 3, 2],
    notes: 'D · F# · A', bass: 'D, 4-я струна', mood: 'ярко, торжественно',
    desc: 'Играют только четыре тонкие струны. Указательный на 3-й струне (2-й лад), безымянный на 2-й (3-й лад), средний на 1-й (2-й лад). Мажорная терция F# придаёт блеск.',
    facts: [['Ноты', 'D F# A'], ['Бас', 'D, 4-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'Dm', name: 'Dm', type: 'basic', title: 'Ре минор', key: 'KeyH', keyLabel: 'H',
    frets: [-1, -1, 0, 2, 3, 1], fingers: [-1, -1, 0, 2, 3, 1],
    notes: 'D · F · A', bass: 'D, 4-я струна', mood: 'сумрачно, нежно',
    desc: 'Тот же рисунок, что у D, но указательный палец ставится на 1-ю струну (1-й лад), средний — на 3-ю (2-й лад), безымянный — на 2-ю (3-й лад). Малая терция F делает аккорд мягче.',
    facts: [['Ноты', 'D F A'], ['Бас', 'D, 4-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'E', name: 'E', type: 'basic', title: 'Ми мажор', key: 'KeyJ', keyLabel: 'J',
    frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0],
    notes: 'E · G# · B', bass: 'E, 6-я струна', mood: 'энергично, громко',
    desc: 'Указательный на 3-й струне (1-й лад), средний на 5-й (2-й лад), безымянный на 4-й (2-й лад). Доминирующий аккорд ля минора: так и тянет разрешиться в Am.',
    facts: [['Ноты', 'E G# B'], ['Бас', 'E, 6-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'A', name: 'A', type: 'basic', title: 'Ля мажор', key: 'KeyK', keyLabel: 'K',
    frets: [-1, 0, 2, 2, 2, 0], fingers: [-1, 0, 1, 2, 3, 0],
    notes: 'A · C# · E', bass: 'A, 5-я струна', mood: 'открыто, солнечно',
    desc: 'Три пальца стоят «лесенкой» на втором ладу: указательный на 4-й струне, средний на 3-й, безымянный на 2-й. Пятая и первая струны открытые. Мажорная терция C# — ключ к настроению.',
    facts: [['Ноты', 'A C# E'], ['Бас', 'A, 5-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'F', name: 'F', type: 'basic', title: 'Фа мажор (баррэ)', key: 'KeyL', keyLabel: 'L',
    frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barre: 1,
    notes: 'F · A · C', bass: 'F, 6-я струна', mood: 'плотно, уверенно',
    desc: 'Указательный палец прижимает все струны на первом ладу — это баррэ. Безымянный и мизинец ставятся на 5-ю и 4-ю струны (3-й лад), средний — на 3-ю (2-й лад). Требует силы, зато даёт любой аккорд одной формы.',
    facts: [['Ноты', 'F A C'], ['Бас', 'F, 6-я'], ['Приём', 'баррэ, 1-й лад']],
  }
];


export const BASIC_CHORDS = CHORDS;

// Short accompaniment patterns (chord progression + strum rhythm).
export const SONGS = [
  {
    id: 'kuznechik', title: 'Кузнечик', subtitle: 'Am · Dm · E',
    steps: [
      ['Am', 860], ['Am', 860], ['Dm', 860], ['Dm', 860],
      ['E', 860], ['E', 860], ['Am', 860], ['Am', 1150],
    ],
  },
  {
    id: 'spanish', title: 'Испанский', subtitle: 'Am · G · F · E',
    steps: [
      ['Am', 900], ['Am', 900], ['G', 900], ['G', 900],
      ['F', 900], ['F', 900], ['E', 900], ['E', 1150],
    ],
  },
  {
    id: 'bard', title: 'Бардовский круг', subtitle: 'Am · Dm · E7 · A7',
    steps: [
      ['Am', 780], ['Dm', 780], ['E7', 780], ['Am', 900],
      ['A7', 780], ['Dm', 780], ['E7', 780], ['Am', 1100],
    ],
  },
  {
    id: 'blues', title: 'Блюз 12 тактов', subtitle: 'A7 · D7 · E7',
    steps: [
      ['A7', 560], ['A7', 560], ['A7', 560], ['A7', 560],
      ['D7', 560], ['D7', 560], ['A7', 560], ['A7', 560],
      ['E7', 560], ['D7', 560], ['A7', 560], ['E7', 760],
    ],
  },
  {
    id: 'jazz', title: 'Джазовый ii–V–I', subtitle: 'Dm7 · G7 · Cmaj7',
    steps: [
      ['Dm7', 760], ['G7', 760], ['Cmaj7', 900], ['Cmaj7', 600],
      ['Em7', 700], ['A7', 700], ['Dm7', 700], ['G7', 700], ['Cmaj7', 1100],
    ],
  },
  {
    id: 'sevenths', title: 'Септаккорды', subtitle: 'Cmaj7 · Am7 · Dm7 · G7',
    steps: [
      ['Cmaj7', 820], ['Am7', 820], ['Dm7', 820], ['G7', 820],
      ['Em7', 820], ['Am7', 820], ['Dm7', 820], ['G7', 820], ['Cmaj7', 1150],
    ],
  },
  {
    id: 'add', title: 'С надстройками', subtitle: 'Cadd9 · Gadd9 · Dsus4 · Asus4',
    steps: [
      ['Cadd9', 820], ['Gadd9', 820], ['Dsus4', 820], ['Asus4', 820],
      ['Eadd9', 820], ['Gadd9', 820], ['Cadd9', 1050],
    ],
  },
  {
    id: 'ninths', title: 'Нонаккорды', subtitle: 'C9 · Dm9 · Em9 · A9',
    steps: [
      ['C9', 780], ['Dm9', 780], ['Em9', 780], ['A9', 780],
      ['Dm9', 780], ['C9', 1050],
    ],
  },
];

const basicVoicingCache = new Map();
function basicVoicingMeta(frets) {
  const fretted = frets.filter((f) => f > 0);
  const minFret = fretted.length ? Math.min(...fretted) : 0;
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  const open = frets.some((f) => f === 0);
  return { open, kind: open ? 'open' : 'closed', minFret, maxFret };
}
function withBasicVoicings(basic) {
  if (basicVoicingCache.has(basic.id)) return basicVoicingCache.get(basic.id);
  const parsed = parseChordId(basic.id);
  const closed = parsed
    ? generatedVoicings(parsed.rootId, parsed.qualityId).filter((v) => !v.open)
    : [];
  const own = {
    frets: basic.frets.slice(),
    fingers: basic.fingers ? basic.fingers.slice() : [],
    barre: basic.barre || 0,
    barreSpan: basic.barreSpan || null,
    ...basicVoicingMeta(basic.frets),
  };
  const voicings = [own];
  const open = own.open ? null : (parsed ? generatedVoicings(parsed.rootId, parsed.qualityId).find((v) => v.open) : null);
  if (open) voicings.push(open);
  for (const v of closed) voicings.push(v);
  const meta = parsed ? chordMeta(parsed.rootId, parsed.qualityId) : null;
  const decorated = {
    ...basic,
    quality: parsed ? parsed.qualityId : basic.quality,
    formula: meta ? meta.formula : basic.formula,
    tones: meta ? meta.tones : basic.tones,
    voicings,
    openAvailable: own.open || !!open,
  };
  basicVoicingCache.set(basic.id, decorated);
  return decorated;
}

export function getChord(id) {
  const basic = CHORDS.find((c) => c.id === id);
  if (basic) return withBasicVoicings(basic);
  const parsed = parseChordId(id);
  if (!parsed) return null;
  const gen = generatedChord(parsed.rootId, parsed.qualityId);
  return gen && gen.frets.length ? gen : null;
}

// SVG fingering diagram: 6 strings (low E on the left), 4 frets, shifts up for higher positions.
// opts.interactive adds hit zones for manual editing (cells + head zone per string);
// opts.start overrides the first fret shown in the 4-fret window.
export function chordSVG(chord, opts = {}) {
  const W = 244, H = 196;
  const left = 36, top = 46, sg = 28, fg = 32, nFrets = 4;
  const body = [];
  const strX = (i) => left + i * sg;
  const posFrets = chord.frets.filter((f) => f > 0);
  const maxFret = posFrets.length ? Math.max(...posFrets) : 1;
  const start = opts.start
    ? Math.max(1, Math.min(16, Math.round(opts.start)))
    : (maxFret > nFrets ? Math.max(1, maxFret - nFrets + 1) : 1);
  const yFor = (f) => top + (f - start + 0.5) * fg;

  if (chord.barre) {
    const y = yFor(chord.barre);
    const span = [];
    if (chord.barreSpan) span.push(chord.barreSpan[0], chord.barreSpan[1]);
    else for (let i = 0; i < 6; i++) if (chord.frets[i] >= chord.barre) span.push(i);
    const i0 = span.length ? Math.min(...span) : 0;
    const i1 = span.length ? Math.max(...span) : 5;
    const x0 = strX(i0) - 11, x1 = strX(i1) + 11;
    body.push(`<rect class="barre" x="${x0}" y="${y - 8}" width="${x1 - x0}" height="16" rx="8"/>`);
  }
  for (let i = 0; i < 6; i++) {
    body.push(`<line class="str${i < 3 ? ' wound' : ''}" x1="${strX(i)}" y1="${top}" x2="${strX(i)}" y2="${top + nFrets * fg}"/>`);
  }
  for (let j = 0; j <= nFrets; j++) {
    const y = top + j * fg;
    body.push(`<line class="${j === 0 && start === 1 ? 'nut' : 'fret'}" x1="${left}" y1="${y}" x2="${strX(5)}" y2="${y}"/>`);
  }
  for (let i = 0; i < 6; i++) {
    const f = chord.frets[i];
    const x = strX(i);
    if (f < 0) {
      body.push(`<path class="mute" d="M${x - 5} ${top - 22} L${x + 5} ${top - 12} M${x + 5} ${top - 22} L${x - 5} ${top - 12}"/>`);
    } else if (f === 0) {
      body.push(`<circle class="open" cx="${x}" cy="${top - 17}" r="4.6"/>`);
    } else {
      const y = yFor(f);
      const finger = chord.fingers ? chord.fingers[i] : 0;
      body.push(`<circle class="dot" cx="${x}" cy="${y}" r="9.5"/>`);
      if (finger > 0 && !(chord.barre && f === chord.barre)) {
        body.push(`<text class="finger" x="${x}" y="${y + 3.4}">${finger}</text>`);
      } else if (chord.barre && f === chord.barre) {
        const span = [];
        if (chord.barreSpan) span.push(chord.barreSpan[0], chord.barreSpan[1]);
        else for (let k = 0; k < 6; k++) if (chord.frets[k] >= chord.barre) span.push(k);
        const mid = ((span.length ? Math.min(...span) : 0) + (span.length ? Math.max(...span) : 5)) / 2;
        let barreFinger = 1;
        if (chord.fingers) {
          for (let k = Math.min(...span); k <= Math.max(...span); k++) {
            if (chord.frets[k] === chord.barre && chord.fingers[k] > 0) { barreFinger = chord.fingers[k]; break; }
          }
        }
        if (i === Math.min(...span)) body.push(`<text class="finger barre-label" x="${strX(mid)}" y="${y + 3.4}">${barreFinger}</text>`);
      }
    }
  }
  const names = ['E', 'A', 'D', 'G', 'B', 'E'];
  for (let i = 0; i < 6; i++) {
    body.push(`<text class="sname" x="${strX(i)}" y="${top + nFrets * fg + 20}">${names[i]}</text>`);
  }
  body.push(`<text class="pos" x="${left - 22}" y="${top + 14}">${start}</text>`);
  body.push(`<text class="pos" x="${left - 22}" y="${top + fg * nFrets - 4}">${start + nFrets - 1}</text>`);
  if (opts.interactive) {
    const hit = [];
    // head zone above the nut: toggles open / muted
    for (let i = 0; i < 6; i++) {
      const x = strX(i);
      hit.push(`<rect class="hit hit-head" data-string="${i}" data-kind="head" x="${x - sg / 2}" y="${top - 34}" width="${sg}" height="32"/>`);
    }
    // playable frets: every cell in the visible window
    for (let j = 0; j < nFrets; j++) {
      const f = start + j;
      for (let i = 0; i < 6; i++) {
        const x = strX(i);
        hit.push(`<rect class="hit hit-cell" data-string="${i}" data-fret="${f}" x="${x - sg / 2}" y="${top + j * fg}" width="${sg}" height="${fg}"/>`);
      }
    }
    body.push(`<g class="hit-layer">${hit.join('')}</g>`);
  }
  const cls = `chord-svg${opts.interactive ? ' interactive' : ''}`;
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${chord.ariaLabel || `Аппликатура ${chord.name}`}">${body.join('')}</svg>`;
}
