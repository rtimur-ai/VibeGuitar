// Chord library for standard tuning (E A D G B E, low E = string 0).
// frets[i]: fret for string i; 0 = open, -1 = muted.
// fingers[i]: 1 index, 2 middle, 3 ring, 4 little, 0 open, -1 muted.

export const CHORDS = [
  {
    id: 'Am', name: 'Am', title: 'Ля минор', key: 'KeyA', keyLabel: 'A',
    frets: [-1, 0, 2, 2, 1, 0], fingers: [-1, 0, 2, 3, 1, 0],
    notes: 'A · C · E', bass: 'A, 5-я струна', mood: 'мягко, задумчиво',
    desc: 'Самый первый аккорд гитариста. Указательный палец — на 2-й струне (1-й лад), средний и безымянный — на 4-й и 3-й струнах (2-й лад). Шестая струна не играет: начинайте с пятой.',
    facts: [['Ноты', 'A C E'], ['Бас', 'A, 5-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'Em', name: 'Em', title: 'Ми минор', key: 'KeyS', keyLabel: 'S',
    frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0],
    notes: 'E · G · B', bass: 'E, 6-я струна', mood: 'глубоко, открыто',
    desc: 'Самый лёгкий аккорд: всего два пальца на втором ладу — средний на 5-й струне и безымянный на 4-й. Все остальные струны открытые, поэтому звучит полно и объёмно.',
    facts: [['Ноты', 'E G B'], ['Бас', 'E, 6-я'], ['Пальцы', '2-3']],
  },
  {
    id: 'C', name: 'C', title: 'До мажор', key: 'KeyD', keyLabel: 'D',
    frets: [-1, 3, 2, 0, 1, 0], fingers: [-1, 3, 2, 0, 1, 0],
    notes: 'C · E · G', bass: 'C, 5-я струна', mood: 'светло, празднично',
    desc: 'Указательный на 2-й струне (1-й лад), средний на 4-й (2-й лад), безымянный на 5-й (3-й лад). Шестая струна приглушена, открытая 3-я даёт светлую ноту G.',
    facts: [['Ноты', 'C E G'], ['Бас', 'C, 5-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'G', name: 'G', title: 'Соль мажор', key: 'KeyF', keyLabel: 'F',
    frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3],
    notes: 'G · B · D', bass: 'G, 6-я струна', mood: 'широко, по-домашнему',
    desc: 'Указательный на 5-й струне (2-й лад), средний на 6-й (3-й лад), безымянный на 1-й (3-й лад). Четыре средние струны остаются открытыми — аккорд звучит особенно звонко.',
    facts: [['Ноты', 'G B D'], ['Бас', 'G, 6-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'D', name: 'D', title: 'Ре мажор', key: 'KeyG', keyLabel: 'G',
    frets: [-1, -1, 0, 2, 3, 2], fingers: [-1, -1, 0, 1, 3, 2],
    notes: 'D · F# · A', bass: 'D, 4-я струна', mood: 'ярко, торжественно',
    desc: 'Играют только четыре тонкие струны. Указательный на 3-й струне (2-й лад), безымянный на 2-й (3-й лад), средний на 1-й (2-й лад). Мажорная терция F# придаёт блеск.',
    facts: [['Ноты', 'D F# A'], ['Бас', 'D, 4-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'Dm', name: 'Dm', title: 'Ре минор', key: 'KeyH', keyLabel: 'H',
    frets: [-1, -1, 0, 2, 3, 1], fingers: [-1, -1, 0, 2, 3, 1],
    notes: 'D · F · A', bass: 'D, 4-я струна', mood: 'сумрачно, нежно',
    desc: 'Тот же рисунок, что у D, но указательный палец ставится на 1-ю струну (1-й лад), средний — на 3-ю (2-й лад), безымянный — на 2-ю (3-й лад). Малая терция F делает аккорд мягче.',
    facts: [['Ноты', 'D F A'], ['Бас', 'D, 4-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'E', name: 'E', title: 'Ми мажор', key: 'KeyJ', keyLabel: 'J',
    frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0],
    notes: 'E · G# · B', bass: 'E, 6-я струна', mood: 'энергично, громко',
    desc: 'Указательный на 3-й струне (1-й лад), средний на 5-й (2-й лад), безымянный на 4-й (2-й лад). Доминирующий аккорд ля минора: так и тянет разрешиться в Am.',
    facts: [['Ноты', 'E G# B'], ['Бас', 'E, 6-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'A', name: 'A', title: 'Ля мажор', key: 'KeyK', keyLabel: 'K',
    frets: [-1, 0, 2, 2, 2, 0], fingers: [-1, 0, 1, 2, 3, 0],
    notes: 'A · C# · E', bass: 'A, 5-я струна', mood: 'открыто, солнечно',
    desc: 'Три пальца стоят «лесенкой» на втором ладу: указательный на 4-й струне, средний на 3-й, безымянный на 2-й. Пятая и первая струны открытые. Мажорная терция C# — ключ к настроению.',
    facts: [['Ноты', 'A C# E'], ['Бас', 'A, 5-я'], ['Пальцы', '1-2-3']],
  },
  {
    id: 'F', name: 'F', title: 'Фа мажор (баррэ)', key: 'KeyL', keyLabel: 'L',
    frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barre: 1,
    notes: 'F · A · C', bass: 'F, 6-я струна', mood: 'плотно, уверенно',
    desc: 'Указательный палец прижимает все струны на первом ладу — это баррэ. Безымянный и мизинец ставятся на 5-ю и 4-ю струны (3-й лад), средний — на 3-ю (2-й лад). Требует силы, зато даёт любой аккорд одной формы.',
    facts: [['Ноты', 'F A C'], ['Бас', 'F, 6-я'], ['Приём', 'баррэ, 1-й лад']],
  },
];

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
];

export function getChord(id) {
  return CHORDS.find((c) => c.id === id) || null;
}

// SVG fingering diagram: 6 strings (low E on the left) x 4 frets.
export function chordSVG(chord) {
  const W = 244, H = 196;
  const left = 36, top = 46, sg = 28, fg = 32, nFrets = 4;
  const body = [];
  const strX = (i) => left + i * sg;

  if (chord.barre) {
    const y = top + (chord.barre - 1) * fg + fg / 2;
    body.push(`<rect class="barre" x="${left - 11}" y="${y - 8}" width="${5 * sg + 22}" height="16" rx="8"/>`);
  }
  for (let i = 0; i < 6; i++) {
    body.push(`<line class="str${i < 3 ? ' wound' : ''}" x1="${strX(i)}" y1="${top}" x2="${strX(i)}" y2="${top + nFrets * fg}"/>`);
  }
  for (let j = 0; j <= nFrets; j++) {
    const y = top + j * fg;
    body.push(`<line class="${j === 0 ? 'nut' : 'fret'}" x1="${left}" y1="${y}" x2="${strX(5)}" y2="${y}"/>`);
  }
  for (let i = 0; i < 6; i++) {
    const f = chord.frets[i];
    const x = strX(i);
    if (f < 0) {
      body.push(`<path class="mute" d="M${x - 5} ${top - 22} L${x + 5} ${top - 12} M${x + 5} ${top - 22} L${x - 5} ${top - 12}"/>`);
    } else if (f === 0) {
      body.push(`<circle class="open" cx="${x}" cy="${top - 17}" r="4.6"/>`);
    } else {
      const y = top + (f - 0.5) * fg;
      const finger = chord.fingers ? chord.fingers[i] : 0;
      body.push(`<circle class="dot" cx="${x}" cy="${y}" r="9.5"/>`);
      if (finger > 0 && !(chord.barre && f === chord.barre)) {
        body.push(`<text class="finger" x="${x}" y="${y + 3.4}">${finger}</text>`);
      } else if (chord.barre && f === chord.barre && i === 0) {
        body.push(`<text class="finger barre-label" x="${x + sg * 2.5}" y="${top + (chord.barre - 0.5) * fg + 3.4}">1</text>`);
      }
    }
  }
  const names = ['E', 'A', 'D', 'G', 'B', 'E'];
  for (let i = 0; i < 6; i++) {
    body.push(`<text class="sname" x="${strX(i)}" y="${top + nFrets * fg + 20}">${names[i]}</text>`);
  }
  body.push(`<text class="pos" x="${left - 22}" y="${top + 14}">1</text>`);
  body.push(`<text class="pos" x="${left - 22}" y="${top + fg * nFrets - 4}">${nFrets}</text>`);
  return `<svg class="chord-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Аппликатура ${chord.name}">${body.join('')}</svg>`;
}
