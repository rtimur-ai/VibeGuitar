# AGENTS.md — VibeGuitar («Classica»)

Интерактивная 3D-страница о том, как устроена и звучит классическая гитара.
Итог — один самодостаточный файл `index.html` (Three.js заинлайнен, без внешних запросов),
который собирается из `src/` скриптом `build.mjs`.

## Быстрый старт

```bash
npm install          # three, esbuild, playwright-core
npm run build        # → index.html (~1.1 МБ, всё внутри)
npm run check        # headless Chromium: 124 проверок (нужен /usr/bin/chromium)
```

`build.mjs` и `scripts/check.mjs` умеют подхватывать зависимости из `/tmp/guitar-build/node_modules`,
если локальный `npm install` не сделан (так собрана эта среда).

## Структура

| Файл | Назначение |
|---|---|
| `src/index.template.html` | Каркас страницы: разметка, панель деталей, док струн, панель аккордов. Плейсхолдеры `/*FONTS*/ /*CSS*/ /*JS*/`. |
| `src/style.css` | Вся вёрстка и адаптив (брейкпоинты 1180 / 860 / landscape ≤1000×≤520). |
| `src/app.js` | Сцена, свет, OrbitControls, камера-твины, выбор деталей, хотспоты, струны/тюнеры, аккорды, разрушение, анимационный цикл. |
| `src/model.js` | Процедурная геометрия гитары (мм): корпус, дека, пружины, гриф, лады, головка, колки, струны. |
| `src/handed.js` | Базовая вертикальная поза и горизонтальные позы игровых режимов (`CHORD_POSE`, `FRET_POSE`, `chordPoseAt`). |
| `src/fretviz.js` | 3D-подсветка нажатого лада/струны в режиме игры по ладам (рамка лада, точка, нота-билборд). |
| `src/locales/ru.js`, `src/locales/en.js` | Локализация UI, деталей, аккордов и песен (RU по умолчанию). |
| `src/content.js` | Тексты `PARTS`, координаты `HOTSPOTS`, камеры `VIEWS` / `PART_VIEW`. |
| `src/audio.js` | WebAudio: щипок струны (Karplus-Strong-подобный/осцилляторы), аккорды, перкуссия. |
| `src/chords.js` | 9 базовых аккордов (`CHORDS`/`BASIC_CHORDS`, с `quality`/`formula`/`tones` из `chordMeta`), песни (`SONGS`, 8 шт. — только API `toggleSong`/`stopSong`, UI-раздела нет), `getChord` (базовые + сгенерированные по id через `chordgen.js`), адаптивный генератор SVG-схемы `chordSVG` (окно из 4 ладов сдвигается для высоких позиций). |
| `src/chordgen.js` | Музыкальная теория для системы аккордов с 3 фильтрами: `ROOTS` (12 тоник), `CHORD_CATEGORIES` (4 категории: major, minor, diminished, augmented), `CHORD_FUNCTIONS` (4 функции: seventh, ninth, altered, other), `CHORD_QUALITIES` (30 качеств, включая альтерированные доминанты 7♭5/7♭9/7♯9/7♯11), `qualitiesFor(root, category, function)` (каждая ступень входит ровно в одну категорию и функцию), `bucketCounts(category)`, `chordBucket(quality)`, построение нот по ступеням, автоподбор аппликатур `generatedChord(root, quality)` (открытая форма + закрытые), тексты `QUALITY_TEXT`/`CATEGORY_TEXT`/`FUNCTION_TEXT` и примеры `QUALITY_EXAMPLES`/`BASIC_EXAMPLES`. |
| `src/version.js` | `APP_VERSION` — SemVer-версия инструмента, неброско выводится слева снизу (`#app-version`, `.app-version`). |
| `src/chordviz.js` | 3D-маркеры аппликатуры поверх грифа (точки, номера пальцев, баррэ). |
| `src/destroy.js` | Механика разрушения: 3 стадии, трещины, осколки (Voronoi), щепки, пыль, reset. |
| `scripts/check.mjs` | Автопроверка ключевых сценариев в headless Chromium (124 проверок). |

## Версионирование инструмента

- Источник истины — `package.json` (`version`). `node build.mjs` автоматически
  переносит версию в `src/version.js` (`APP_VERSION`), бейдж `README.md`
  (`version-x.y.z-e2b06a`) и пересобирает `index.html` — достаточно поднять
  версию в `package.json` и выполнить `npm run build`.
- SemVer: при **каждой новой фиче** (и любом заметном изменении поведения) повышайте
  **patch**-компоненту (`1.0.0 → 1.0.1 → 1.0.2 …`); при крупной переработке или
  несовместимом изменении API допустимо повысить minor.
- Версия неброско показывается слева снизу как `v1.0.2` (`#app-version.app-version`,
  `aria-label="Версия инструмента"`, `title` = версия, `pointer-events: none`, низкий
  контраст). Не делайте её заметной или крупной; при редизайне сохраняйте левый нижний
  угол и полупрозрачный вид.
- `APP_VERSION` экспортируется в `window.__guitar.APP_VERSION`; `scripts/check.mjs`
  сверяет текст `#app-version`, `APP_VERSION`, бейдж README и версию из `package.json`.

## Соглашения по координатам модели

- Локальные координаты `buildGuitar()` — в миллиметрах: `x` поперёк корпуса,
  `+y` к подставке (хвост на `+y`, головка на `-y`), верхняя дека смотрит в `+z`.
- Струны: индекс 0 = низкая E (толстая), 5 = высокая E. Порядок
  **инвертирован под правую гитару**: `nutXs = [21.5, 13.2, 4.8, -4.8, -13.2, -21.5]`,
  `saddleXs = [29.5, 17.7, 5.9, -5.9, -17.7, -29.5]` — низкая E на `+X` в локальных
  координатах. Колки: `strIdx = side > 0 ? i : 3 + i` (сторона `+X` — басовые
  струны), подвод струн к роллерам `side = i < 3 ? 1 : -1`, бусины подставки
  `x = (2.5 - i) * 10.6`. `stringDangles` и `stringHits` берут знак от `xNut`,
  поэтому обрыв струны уходит наружу от грифа с правильной стороны.
- **Базовая поза — вертикальная** (`BASE_POSE` в `src/handed.js`):
  `rotation.z = π`, `position = (0, 312, 0)` — гитара стоит прямо, гриф вверх.
  Благодаря инвертированным струнам при взгляде спереди низкая E слева,
  высокая e справа (правая гитара). `VIEWS`, `PART_VIEW` и `HOTSPOTS` в
  `content.js` написаны прямо в этой системе — никакого пересчёта камер нет.
- Любой код, который читает/пишет мировые координаты (пикинг, разрушение),
  обязан вызывать `guitar.updateMatrixWorld(true)` и пересчитывать
  `_invGuitar.copy(guitar.matrixWorld).invert()` после изменения позы.
- **Колки в игровых режимах.** В `state.chordsOpen || state.fretsOpen` колок
  по-прежнему можно тянуть (`tunerDrag` крутит и настраивает струну, на время
  перетаскивания `controls.enabled = false` и затем восстанавливается), но
  короткий тап по колку не вызывает `selectPart('tuners')` и не двигает камеру
  (страховка в `endTunerDrag`); вне этих режимов тап по колку выбирает деталь
  `tuners`.
- **Двойной тап по колку** (`endTunerDrag`, окно 380 мс на тот же `strIdx`)
  возвращает струну в строй: `retuneString()` сбрасывает `tuningCents` в 0,
  выравнивает `tunerAngle` по целому числу оборотов и щипает струну; тост
  `toast.tuned`. Для сломанной струны двойной тап игнорируется (нужен
  restring); первое нажатие в обычном режиме по-прежнему выбирает `tuners`.

## Режим аккордов и игра по ладам: поворот в горизонталь «как у игрока»

- `CHORD_POSE` (`src/handed.js`): `deltaZ = +π/2` (из вертикали поворот на 90°:
  гриф слева, корпус справа, низкая E снизу — вид на деку правой гитары),
  `tiltX = -1.35` (гитара лежит почти плоско, дека под углом ~13° к зрителю —
  «лежит перед ним», а не стоит торчком), `pivot = [0, -68, 0]` (мировая
  точка локальной оси `(0, 380, 0)` в базе), `pivotLocalY = 380` — поворот идёт
  вокруг локальной точки, чтобы гитара «качалась» на месте, а не уезжала.
- `FRET_POSE` (режим игры по ладам, кнопка «Лады» / клавиша `T`) — та же
  горизонталь, но `tiltX = -1.18` (чуть сильнее наклон к зрителю, чтобы гриф
  был хорошо читаем и кликабелен). В нём `pluckString`/клик по грифу
  (`pointerup` → `fretFromY` + ближайшая струна по `nutXs/saddleXs`) вызывает
  `showFretMark()` → `fretViz.setMark()` (рамка лада, точка, нота-билборд) и
  обновляет `#fp-readout`. `state.lastFret` хранит последнюю ноту.
  `fretFromY` использует `Math.ceil` по непрерывному номеру лада: область между
  порожками k-1 и k — это лад k (иначе клик по центру ячейки давал k-1).
  Зона открытой струны широкая: `local.y <= FRET_OPEN_ZONE_MAX_Y` (2.5 мм за
  порожком), сам порожек (`id === 'nut'`) и ~14 мм головки позади порожка;
  в `pointerup` для fretsOpen в хит-листе допускаются `string/fretboard/nut/headstock`.
  В `fretviz.js` при `fret === 0` `cellFor(0)` возвращает `null` (клетка лада не
  рисуется), маркер ставится у порожка на `y = -12` с кольцом в плоскости струны;
  для `fret >= 1` — рамка ячейки и точка в центре лада.
- `playerPose` (`'chords' | 'frets'`) выбирает позу в `applyChordPose()`;
  оба режима занимают один слот камеры (`savedCam`, `savedMaxDist`), поэтому
  при переключении между ними `close*({ restoreCamera: false, skipPose: true })`
  сохраняет исходную камеру для возврата при закрытии. Свободный прямоугольник
  считается от панели активного режима (`getPanelFreeRect(panelEl)`).
- `chordPoseAt(t, pose)` в `src/handed.js` считает тройку `(rx, rz, position)` для
  смеси t∈[0,1] с учётом порядка осей XYZ в THREE: `rotation.z = π + deltaZ·t`,
  `rotation.x = tiltX·t`, а позиция выводится из условия неподвижности мировой
  точки pivot (важно: поворот X применяется после Z, поэтому `y = pivot.y -
  L·cos(rz)·cos(rx)`). `applyChordPose(t)` в `app.js` просто пишет этот результат;
  интерполяция `state.chordTilt` 0→1, ease за 780 мс.
- Камера режимов вычисляется **детерминированно** в `computeChordView(pose?, free?)`:
  угол обзора фиксирован (`fwd = (-0.04, -0.74, -0.67)` — смотрим сверху на
  лежащую перед нами гитару), а дистанция и цель подбираются бисекцией так,
  чтобы 8 углов 3D-бокса гитары (`x ±158, y -158…820, z -50…64`) вписались в
  свободный прямоугольник экрана (`getChordFreeRect()` / `getFretFreeRect()` →
  `getPanelFreeRect()`), не занятый панелью. Кадр «на вырост» = множитель 1.0.
  Не заменяйте это итеративным подгоном по проекции — он осциллирует.
  Позу для бокса берите из того же `chordPoseAt(1, pose)`, не дублируйте формулы.
- На узких/портретных экранах камера отъезжает дальше стандартного
  `controls.maxDistance = 2900`, поэтому при открытии панели лимит временно
  поднимается до 9000 и возвращается при закрытии (`savedMaxDist`).
- Панель аккордов на мобильных (`≤860px`) — нижний лист (`bottom: 12px`),
  на ландшафтных телефонах (`H ≤ 520 и W ≤ 1000`) — узкая колонка слева
  (`right: 46vw`); свободный прямоугольник для гитары считается от её
  `offsetLeft/Top/Width/Height`, так что при смене вёрстки панели
  подгонка подстроится сама. При resize, если панель открыта и
  `state.chordAutoFrame`, кадр пересчитывается (`onResize`).
- При закрытии панели возвращается сохранённая камера (`savedCam`).
  При разрушении гитары `closeChordPanel({ restoreCamera: false })` — камерой
  управляет `applySmash`.
- Номера пальцев на 3D-маркерах билбордятся к камере (`faceCamera` в
  `src/chordviz.js`, вызывается из `update(dt, time, camera)`): без этого
  после наклона гитары цифры читались бы с ребра. Текстура цифры — заполненный
  золотой круг с светлой обводкой и тёмной цифрой (`makeDigitTexture`, canvas
  128×128), плоскость бейджа 10.5 мм, `renderOrder = 5`, вынесена вперёд точки/баррэ;
  держите её крупной и контрастной, иначе цифры тонут на 3D-модели.

## Библиотека аккордов: система с фильтрами (расширенный режим)

- База — 9 базовых аккордов `CHORDS` (`type: 'basic'`, у них `key`/`keyLabel` для
  клавиш `A–L`). Остальные аккорды не перечислены вручную: их строит
  `src/chordgen.js` как `тоника × качество`.
- Система устроена как **три последовательных фильтра** (никаких матриц и
  дублирования — каждый аккорд встречается ровно один раз):
  1. **Тоника** — `ROOTS`, 12 тоник (`C Db D Eb E F F# G Ab A Bb B`).
  2. **Категория** — `CHORD_CATEGORIES`, 4 шт.: `major` (мажорные), `minor`
     (минорные), `diminished` (уменьшенные), `augmented` (увеличенные).
     `q.category` у каждого качества задаёт ровно одну категорию.
  3. **Функция** — `CHORD_FUNCTIONS`, 4 шт. + служебная вкладка `all` («Все»):
     `seventh` (7-аккорды), `ninth` (9-аккорды), `altered` (с увеличенными и
     уменьшенными ступенями: m7♭5, mMaj7, 7♯5, 7♭5, 7♭9, 7♯9, 7♯11),
     `other` (остальные джазовые: трезвучия, 6, add9, sus, 11/13).
     `q.function` у каждого качества задаёт ровно одну функцию.
  Полный каталог — `CHORD_QUALITIES`, 30 качеств: major 18 (maj, 6, add9, sus2,
  sus4, maj7, 7, 7sus4, maj9, 9, 7♭5, 7♭9, 7♯9, 7♯11, maj11, 11, maj13, 13),
  minor 7 (m, m6, m7, mMaj7, m9, m11, m13), diminished 3 (dim, dim7, m7♭5),
  augmented 2 (aug, 7♯5). Итого `12 × 30 = 360` аккордов; id = `root + suffix`
  (`Dm7`, `Ebmaj9`, `F#sus4`, `C7#5`, `C7#9`, `Bdim7`). Внутри категории
  качества идут от простого к богатому — `qualitiesFor()` сохраняет этот порядок.
- Хелперы фильтра: `qualitiesFor(rootId, categoryId, functionId)` (null / `'all'`
  = без ограничения), `chordsFor(rootId, categoryId, functionId)`,
  `bucketCounts(categoryId)` (число аккордов по функциям для подписей вкладок),
  `chordBucket(qualityId)` (категория/функция аккорда — для синхронизации при
  выборе аккорда из песен/списка).
- `rootDisplay()` и `spellTone()`/`spellInterval()` дают правильную ноту
  (`Bb`, `F♯`, `B♭♭` для dim7) по ступеням `degrees` (1, ♭3, 5, ♭7, 9, ♯9, ♯11, 13…).
- `generatedChord(rootId, qualityId)` строит аппликатуры двумя переборами:
  `collectOpenVoicing()` — **открытая форма у порожка** (≥ 1 открытая струна,
    звучащие струны подряд, бас предпочтительно тоника, все обязательные ступени,
    растяжка зажатых ладов ≤ 3 разницы, лады 0..4); берётся лучшая по скорингу.
    Есть у 312 из 360 аккордов. У 47 аккордов ни одна ступень не совпадает с
    открытыми E A D G B (Cdim, Cm7b5, Db, Dbmaj7, Eb min, Fm, F#, Ab, Bb min и
    др.), а Gdim требует неудобной разрывной хватки — открытой формы нет.
    Если открытой формы нет, первой идёт самая низкая закрытая позиция, формы
    помечены `openFallback: true`, а UI показывает подсказку `chords.noOpen`.
  `collectClosedVoicings()` — **подвижные закрытые формы**: бас — тоника
    (`bass = 0..3`, лад баса 1..12), звучащие струны подряд, все ступени (кроме
    `optionalDegrees`: квинта в 9/7♭9/7♯9/7♯11, квинта и нона в 11,
    квинта/нона/ундецима в 13), растяжка ≤ 3 ладов разницы (4 лада включительно).
    Берётся лучшая форма на каждой позиции (`minFret`), от 2 до 5 закрытых форм
    на аккорд; форма в 4 лада — только fallback (оценка −90 за разницу 3).
  Пальцы назначает `assignFingers()`: без баррэ до 4 пальцев; баррэ — только
    классической формы (остальные пальцы выше порожка баррэ) и только если без
    него не хватает пальцев (или оно экономит пальцы). Результат кэшируется по id.
  `voicings[0]` — форма по умолчанию (открытая, если есть). Каждая форма несёт
  `open: boolean`, `kind: 'open' | 'closed'`, `minFret`, `maxFret`.
  Проверяется в `scripts/check.mjs` (351 не-базовый аккорд: открытая форма ровно
  когда она возможна, ≥ 2 закрытых; ступени/растяжка/лад ≤ 12).
- **Несколько позиций (форм) на аккорд.** `generatedChord()` кладёт формы в
  `chord.voicings` — массив `{frets, fingers, barre, barreSpan, minFret, maxFret,
  open, kind, openFallback?}`; `voicings[0]` — форма по умолчанию (открытая, если
  существует; она же в `frets/fingers/barre`). Закрытые альтернативы — лучшая форма
  на каждой другой позиции (по `minFret`), поэтому у каждого аккорда открытая +
  2..5 закрытых. `generatedVoicings(rootId, qualityId)` отдаёт список. Базовые
  аккорды (`getChord`) тоже получают `voicings`: своя ручная форма + открытая
  (если не она) + закрытые генератором. В UI в `#cp-facts` у аккорда с формами
  рисуется `.fact-voicing` с кнопками `#cp-voicings .cp-voicing-btn[data-voicing]`
  (подпись: `открытая` у открытой формы, иначе диапазон ладов `3–5`; классы
  `.open` / `.closed`, title = «Позиция лады 3–5: x 5 3 5 3 5» + тип). Клик
  вызывает `selectVoicing(i, { strum: true })`: `withVoicing(chord, i)` возвращает
  копию аккорда с выбранными `frets/fingers/barre` и `voicingIndex`, обновляется
  SVG-схема, 3D-маркеры и звучание. `state.chordVoicing` хранит выбор; при смене
  аккорда (`setChord`, `toggleSong`) он сбрасывается на 0, повторный выбор того же
  аккорда сохраняет позицию. На ≤860px/ландшафте `.cp-facts` скрывается **кроме**
  `.fact-voicing` — селектор позиций виден и на мобильном. В `window.__guitar` есть
  `setVoicing(i)`.
- `getChord(id)` в `chords.js` сначала ищет базовый аккорд, иначе `parseChordId`
  → `generatedChord`. Сгенерированный аккорд имеет `generated: true`, `root`,
  `quality`, `category`, `function` (`direction` — алиас `function`),
  `formula: '1–♭3–5–♭7'`, `tones: ['D','F','A','C']`, `openAvailable`,
  `barreSpan: [i0, i1]` (используется `chordSVG` и `chordviz.js`, чтобы баррэ
  рисовалось только по нужным струнам; для ручных аккордов fallback — все
  струны с `fret >= barre`).
- UI: кнопка `#cp-ext-toggle` («Расширенные»/«Extended») открывает `#cp-ext`:
  три строки-фильтра — тоники `#cp-tonics .cp-tonic[data-root]`, категории
  `#cp-categories .cp-category[data-category]`, функции
  `#cp-functions .cp-function[data-function]` (подпись = «Название · количество»,
  пустые бакеты приглушены `.empty`), и под ними чипы аккордов выбранного среза
  `#cp-ext-chips .cp-chip[data-chord]`. `renderBuilder()` перерисовывает все
  фильтры, счётчики и чипы; клик по чипу обновляет `state.chordRoot` и вызывает
  `setChord(id, { strum: true })`. `setExtendedMode(on)` переключает
  `state.chordsExtended`, класс `body.chords-extended`/`.chords-panel.extended`
  (плотная вёрстка, панель влезает в 1440×900 без прокрутки) и пересчитывает
  кадр (`reframeChordPanel()` → `computeChordView()`). В `state` — `chordRoot`,
  `chordCategory` (по умолчанию `'major'`), `chordFunction` (по умолчанию `'all'`).
  При смене категории, если текущая функция в ней пуста, сбрасывается на `'all'`.
  При проигрывании песни, если режим открыт, фильтры подстраиваются под аккорд
  (`chordBucket`), а выбранная функция сохраняется, если аккорд в неё входит.
- **Баррэ и подписи пальцев.** В 3D-маркере и SVG-схеме цифра на баррэ берётся с
  пальца на зажатых баррэ струнах (`fingers[k]` для `k` в `barreSpan` с
  `frets[k] === barre`), а не с `fingers[0]` — у закрытых форм бывает заглушена
  нижняя струна (`fingers[0] === -1`), и баррэ показывало «-1» (например, B11).
  В ручном редакторе `buildCustomChord()` вызывает `assignFingers(frets)` из
  `chordgen.js` (экспортирован), так что баррэ определяется автоматически:
  `barre`, `barreSpan`, пальцы в `fingers`.
  В `window.__guitar` есть `setBuilder(root, category, fn)`, `getChord`, `ROOTS`,
  `CHORD_CATEGORIES`, `CHORD_FUNCTIONS`, `CHORD_QUALITIES`, `APP_VERSION`.
- Описание выбранного аккорда (единообразно для базовых и сгенерированных):
  `syncChordUI()` собирает `#cp-desc` как «Формула 1–♭3–5–♭7. Ноты: D F A C.
  <QUALITY_TEXT.desc>» (через `chordTheory(chord)`: `quality`/`formula`/`tones` из
  `chordMeta` для обоих типов; тоники в описании нет). Факты `#cp-facts` — только
  `Формула`, `Ноты` и `.fact-voicing` с позициями форм; у базовых больше нет
  `Бас`/`Пальцы`/старых `facts`. Блок примеров `#cp-examples` («Где услышать» —
  `LOCALES[lang].examples[quality]` или `[chord.id]` для базовых). Тексты качеств —
  `QUALITY_TEXT` в `chordgen.js` (RU) и `qualities` в `en.js`; категории —
  `CATEGORY_TEXT` (RU) / `categories` в `en.js`; функции — `FUNCTION_TEXT` (RU) /
  `functions` в `en.js`; русские названия тоник — `TONIC_NAMES.ru` → `ru.tonics`.
- `SONGS` — 8 песен: kuznechik, spanish + bard (Am Dm E7 A7), blues (A7 D7 E7),
  jazz (Dm7 G7 Cmaj7), sevenths (Cmaj7 Am7 Dm7 G7), add (Cadd9 Gadd9 Dsus4 Asus4),
  ninths (C9 Dm9 Em9 A9). Все `steps` используют id, которые резолвит `getChord`.
  **UI-раздела «Песни и примеры» в панели аккордов нет** (`.cp-songs-block`/`#cp-songs`/
  `.cp-song` удалены из разметки, CSS и `app.js`); данные `SONGS`, `toggleSong`/
  `stopSong` и `locales.*.songs` оставлены для `window.__guitar`.
- **Грабля с `hidden`:** у `.cp-ext` в CSS задан `display: flex`, который
  перекрывает браузерный `[hidden] { display: none }` — обязательно держите
  правило `.cp-ext[hidden] { display: none; }` (иначе кнопка «Расширенные»
  переключает состояние, но блок визуально не меняется). В `check.mjs` это
  проверяется через `getComputedStyle(extBox).display` и высоту блока.
- Вёрстка: у `.chords-panel` `max-height: calc(100vh - 106px)` и внутренний скролл;
  в `.chords-panel.extended` уменьшены отступы/заголовок/чипы, чтобы панель
  целиком влезала в 1440×900 без прокрутки. На ≤860px панель — нижний лист
  (56vh, скроллится сама), на ландшафте ≤1000×520 — левая колонка со скроллом;
  строки фильтров там складываются (`flex-direction: column`).
- i18n-ключи (`ui`): `chords.builderAria`, `chords.tonic`, `chords.category`,
  `chords.function`, `chords.categoryAria`, `chords.functionAria`,
  `chords.allFunctions`, `chords.allFunctionsTip`, `chords.emptyBucket`,
  `chords.chordAria`,
  `chords.examples`, `chords.formula`, `chords.tones`, `chords.voicing`,
  `chords.movable`, `chords.voicingOpen`, `chords.voicingClosed`,
  `chords.voicingOpenShort`, `chords.noOpen`, `chords.voicingAria`,
  `chords.voicingTitle`, `chords.voicingAuto`, `chords.fretsRange`,
  `chords.extTitle`. Примеры названий песен — латиницей (не переводятся),
  подписи исполнителей/описания — в `examples` обоих словарей.

## Ручной редактор аккорда (custom mode)

- Кнопка `#cp-custom-toggle` («Свой аккорд» / «Custom chord», `aria-pressed`) в `.cp-toolbar`
  рядом с `#cp-ext-toggle`. Открывает `#cp-custom` (`.cp-ext.cp-custom`) и класс
  `chords-panel.custom` / `body.chords-custom`; блок песен и `.cp-ext` при этом скрыты.
  Повторное нажатие, закрытие панели, выбор обычного аккорда (`setChord`), `toggleSong` и
  `setExtendedMode(true)` выключают редактор и возвращают обычный аккорд
  (`state.customReturnId`). В `#cp-custom` — строка статуса `#cp-custom-result`
  (распознанное имя или `chords.customUnknown`), переключатель видимых ладов схемы
  `‹ #cp-custom-window ›`, «Очистить» (`#cp-custom-clear` → все струны `-1`) и
  «Выбрать» (`#cp-custom-match` → `setChord` распознанного аккорда).
- Черновик — `state.customFrets` (`-1` заглушена, `0` открытая, `1…19` лад). Клик по
  клетке лада ставит лад; повторный клик по тому же ладу снимает палец в открытую;
  клик по другому ладу переносит палец. Клик по зоне порожка (над порожком в SVG,
  зона за порожком на 3D-грифе) переключает струну `0 ↔ -1`. Кнопки `‹ ›` листают
  окно схемы на 1 лад (`shiftCustomWindow(±1)`, окно 2–5 и т.д.). В режимах аккордов
  и ладов клик по грифу/корпусу не выбирает деталь и не уводит камеру (`pointerup`
  выходит до `selectPart`).
- SVG-схема — `chordSVG(chord, { interactive: true, start })` в `src/chords.js`: добавляет
  `.hit-layer` с `.hit-cell[data-string][data-fret]` и `.hit-head[data-string]`.
  3D-ввод — призрачные `.ghost`-меши в `chordViz.setEditable(true)` (визуальная подсветка
  клеток) и `pickCustomCell(e)` в `app.js`, который переводит клик в локальные координаты
  гитары (`updateMatrixWorld` + обратная матрица) и определяет струну/лад; клики в
  custom mode обрабатываются в `pointerup` ДО `pluckString`/выбора деталей, `fretsOpen`
  не затрагивается.
- Распознавание — чистая `recognizeChord(frets, { basicIds })` в `src/chordgen.js`:
  pitch classes звучащих струн должны быть подмножеством ступеней качества, обязательны
  тоника и все не-опциональные ступени (`optionalDegrees`, квинта может опускаться в
  септаккордах/надстройках); скоринг предпочитает точный набор, тонику в басу, более
  простые качества и базовые аккорды. При отсутствии совпадения — «Не определено»/«Unknown».
  `recognizeChordVariants(frets, { basicIds, maxAlternatives })` возвращает `{ best,
  alternatives, candidates }`: `best` — то же, что у `recognizeChord`, а `alternatives` —
  другие аккорды библиотеки, которым подходит аппликатура, с `missingDegrees`
  (`{ degree, tone }`) — опущенными ступенями (например, B–D–E–A: основной `E7sus4`,
  вариант `Bm11` с отсутствующими 5 и 9). В редакторе варианты рисуются чипами
  `#cp-custom-variants .cp-custom-variant[data-chord]` с подписью «отсутствуют ступени:
  …»; клик выбирает этот аккорд (`pickCustomChordId`). В `window.__guitar`:
  `getCustomVariants`, `pickCustomVariant`, `recognizeChordVariants`.
- `window.__guitar`: `openCustomChord`, `closeCustomChord`, `toggleCustomMode`,
  `setCustomFret(s, f)`, `setCustomFrets(frets)`, `editCustomFret`, `toggleCustomHead`,
  `clearCustomChord`, `getCustomChord`, `getCustomMatch`, `playCustomChord`,
  `pickCustomChord`, `recognizeChord`.
- Ключи i18n (`ui`): `chords.custom`, `customTitle`, `customEditor`, `customClear`,
  `customClearTitle`, `customMatch`, `customMatchTitle`, `customUnknown`, `customHint`,
  `customWindow*`, `customDiagramAria`, `customFretsTitle`. Текст-подсказка
  `chords.customHint` показывается только в общей нижней подсказке панели
  (`.cp-hint-custom` при `.chords-panel.custom`), в `#cp-custom` её больше нет;
  `#cp-desc` в редакторе показывает формулу/ноты/качество (или «Не определено»),
  без инструкции. Общие подсказки в доке (`.hint-row`) — только `1–6` (струна)
  и `T` (режим ладов); ключи `dock.fretsHint` в обоих словарях.

## Грабли и выученные уроки

- **Масштабирование маркеров аккордов.** Анимация появления (`anim`) должна
  иметь `groupScale: false` для `THREE.Group`-маркеров: иначе масштабируется
  группа целиком и ломает позиционирование — масштабировать нужно только
  дочерние меши.
- **Хотспоты** (`HOTSPOTS` в `content.js`) заданы в локальных мм вертикальной
  системы, совпадающей с базовой позой; `updateHotspots()` просто применяет
  `guitar.matrixWorld`, поэтому в режиме аккордов они едут вместе с моделью
  (и там скрыты). Не добавляйте ручное зеркалирование координат.
- **Порядок струн** инвертирован под правую гитару в `src/model.js` (nut/saddle,
  колки, бусины, подвод к головке). `chordviz.js` и SVG-схема `chordSVG` уже
  индексируют струны 0=низкая E…5=высокая e: в SVG низкая E слева, а в
  горизонтальной 3D-позе (вид сверху) она снизу — маркеры строятся из
  `P.nutXs/P.saddleXs`, поэтому согласованы автоматически. При правках
  геометрии струн проверяйте оба представления (3D + SVG).
- **Пикинг струн** пересчитывает обратную матрицу гитары в момент клика —
  это важно, потому что поза меняется в игровых режимах и при разрушении.
- **Обрыв струны** — только кнопкой «×» в доке / кнопкой «Оборвать» в свойствах
  струны или перетяжкой колка; двойной клик по струне больше не рвёт её
  (`lastPluck`-логика удалена).
- **Язык (RU/EN).** Строки UI — через `t(key, vars)` и `data-i18n` /
  `data-i18n-title` / `data-i18n-aria` / `data-i18n-html` (см. `src/locales/*.js`);
  тексты деталей/аккордов/песен берутся из `locParts/locChord/locSong` по `lang`.
  `ru.js` импортирует `PARTS/CHORDS/SONGS` и переиспользует русские тексты,
  `en.js` — самостоятельный словарь; ключи в обоих файлах должны совпадать
  (при добавлении строки обновите оба). `setLang()` обновляет статичные узлы,
  хотспоты, панель, чипы аккордов, текущую ноту режима ладов и `document.title`.
  Новые строки не хардкодьте в `app.js` — только через `t()`. Выбор языка не
  сохраняется между сессиями (по умолчанию всегда RU).
- **Разрушение** использует `guitar.localToWorld()` и `getWorldQuaternion()`
  в момент старта стадии, так что работает с любой позой; после `reset()`
  модель возвращается в текущую базовую (вертикальную) позу.
- **Сборка.** `build.mjs` экранирует `</script` внутри бандла. Проверяйте
  сборку `node build.mjs` после каждого изменения `src/`.
- **Проверка.** `scripts/check.mjs` запускает Chromium с
  `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`
  (программный WebGL) и `--autoplay-policy=no-user-gesture-required` для
  аудио. Для скриншотов удобно использовать Playwright + Pillow-ASCII-превью
  (см. историю в `/tmp/guitar-build/*.mjs` — там же лежат ручные сценарии
  для мобильных вьюпортов, звука и разрушения).
- **Тексты и ракурсы.** `content.js` использует русские строки; при
  добавлении детали заводите запись в `PARTS`, `HOTSPOTS`, `PART_VIEW` и
  кнопку/док при необходимости.
- **Автоповорот** выключается при открытии аккордов (`autoRotateTouched`),
  чтобы гитара не уплывала из кадра.
- **Видимость хотспотов:** при открытой панели аккордов все хотспоты скрыты
  (`if (state.chordsOpen) visible = false`), при cutaway скрываются
  `top/rosette/soundhole/bridge`, а `bracing` появляется только в cutaway.

## Публичный API для отладки

`window.__guitar` содержит: `scene, camera, controls, guitar, state, audio,
destruction, chordViz, selectPart, toggleCutaway, pluckString, breakString,
restringString, setTunerCents, tunerState, applySmash, setChord, strumChord,
openChordPanel, closeChordPanel, toggleChordPanel, toggleSong, stopSong,
setExtendedMode, setBuilder, getChord, CHORDS, BASIC_CHORDS, ROOTS,
CHORD_CATEGORIES, CHORD_FUNCTIONS, CHORD_QUALITIES, APP_VERSION, SONGS,
computeChordView`.

Основные горячие клавиши: `1–6` — щипок струны, `A–L` — выбор аккорда
(повторное нажатие — бой), `C` — cutaway, `R` — автоповорот,
`Esc` — закрыть панель/сбросить вид, `←/→` — переключение деталей.
