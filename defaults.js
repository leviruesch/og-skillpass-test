// Standard-Daten aus dem PDF "Skillspass 2026".
// Sie werden nur EINMAL beim Einrichten in die Datenbank geschrieben (Knopf "Standard laden").
// Danach pflegt der Lead-Coach alles in der App unter Verwaltung.
export const ALLK = ['poly', 'acro', 'parkour', 'tricking'];
const mk = (cat, name, type, o) => Object.assign({ cat, name, type, kinds: ALLK.slice(), lib: false, hint: '', video: '' }, o || {});

export const DEF_TASKS = {
  handstand: mk('Acro', 'Handstand', 'pm', { hint: '+  Beine oben kurz geschlossen · mind. 80° (fast vertikal) · Beine gestreckt\n–  nie in einer geraden Linie / nicht probiert' }),
  kopfstand: mk('Acro', 'Kopfstand', 'pm', { hint: '+  mind. 3 Sek. halten · Beine gestreckt\n–  Beine gar nicht vom Boden hochbekommen' }),
  rollevw: mk('Acro', 'Rolle vorwärts', 'pm', { hint: '+  ohne Hände aufstehen · Kopf berührt Boden nicht\n–  nicht rumgedreht / gestreckt im Liegen gelandet' }),
  rollerw: mk('Acro', 'Rolle rückwärts', 'pm', { hint: '+  Knie berühren Boden beim Aufstehen nicht · kein Nachrutschen der Hände\n–  Bewegung funktioniert nicht richtig' }),
  stage: mk('Ninja', 'Ninja Stage', 'stage', { hint: 'Stage wählen und die erreichten Checkpoints antippen. Jeder Checkpoint gibt einen Punkt. Wer einen Checkpoint nicht schafft, macht am nächsten weiter, dann fehlt ein Punkt.' }),
  ninjapkt: mk('Ninja', 'Ninja Punkte', 'stars', { max: 5, hint: 'Bewertung 1–5' }),
  chase: mk('Chase Tag', 'Chase Tag', 'time', { unit: 's', better: 'low', hint: 'Zeit für Stage' }),
  haengen: mk('Kraft & Sprung', 'Hängen', 'num', { unit: 's', better: 'high', hint: 'Stange, Sekunden' }),
  klimm: mk('Kraft & Sprung', 'Klimmzüge', 'num', { unit: 'Wdh', better: 'high', hint: 'Optional · Anzahl' }),
  dismount: mk('Kraft & Sprung', 'Dismount', 'num', { unit: 'cm', better: 'high', hint: 'Optional · cm\nL1 = 50 cm · L2 = 1 m · L3 = 1,50 m · L4 = 2 m' }),
  lache: mk('Kraft & Sprung', 'Lache', 'num', { unit: 'cm', better: 'high', hint: 'Optional · cm\nL1 = 50 cm · L2 = 1 m · L3 = 1,50 m · L4 = 2 m' }),
  wall: mk('Kraft & Sprung', 'Wall', 'level', { max: 3, hint: 'Optional · Level' }),
  praezi: mk('Parkour', 'Präzi', 'level', { max: 3, hint: 'Level 1–3' }),
  vaults: mk('Parkour', 'Vaults', 'level', { max: 3, hint: 'Auf dem roten Boden:\nL1 = Speed Step · L2 = Lazy, Speed · L3 = Kong, Dash' }),
  armsprung: mk('Parkour', 'Armsprung Return', 'level', { max: 3, hint: 'L1 = auf FA · L2 = im Parkour-Bereich · L3 = im Run' }),
  wallrun: mk('Parkour', 'Wallrun', 'num', { unit: 'cm', better: 'high', hint: 'Optional · erreichte Höhe eintragen' }),
  speedpk: mk('Speed Parkour', 'Speed Parkour', 'time', { unit: 's', better: 'low', hint: 'Zeit für Stage' }),
  standweit: mk('Speed Parkour', 'Standweitsprung', 'num', { unit: 'cm', better: 'high', hint: 'cm' }),
  legraises: mk('Speed Parkour', 'Leg Raises', 'num', { unit: 'Wdh', better: 'high', hint: 'Optional · Anzahl' }),
  z_hs: mk('Zusatzaufgaben', 'Handstand an der Wand halten', 'num', { unit: 's', better: 'high', kinds: [], lib: true }),
  z_team: mk('Zusatzaufgaben', 'Teamwork', 'stars', { max: 5, kinds: [], lib: true }),
  z_bal: mk('Zusatzaufgaben', 'Balance-Parcours', 'stars', { max: 5, kinds: [], lib: true }),
  z_seil: mk('Zusatzaufgaben', 'Seilklettern', 'time', { unit: 's', better: 'low', kinds: [], lib: true }),
  z_rad: mk('Zusatzaufgaben', 'Rad', 'pm', { kinds: [], lib: true }),
  z_tic: mk('Zusatzaufgaben', 'Tic-Tac', 'level', { max: 3, kinds: [], lib: true }),
  z_lie: mk('Zusatzaufgaben', 'Liegestütze', 'num', { unit: 'Wdh', better: 'high', kinds: [], lib: true })
};

export const DEF_STAGES = {
  gelb: { label: 'Gelb', n: 5, col: '#f5c800', video: '' },
  blau: { label: 'Blau', n: 5, col: '#3b82f6', video: '' },
  rot: { label: 'Rot', n: 5, col: '#ef4444', video: '' },
  orange: { label: 'Orange', n: 5, col: '#fb923c', video: '' }
};
export const DEF_KINDS = { poly: 'Polysport', acro: 'Acro', parkour: 'Parkour', tricking: 'Tricking' };
export const DEF_CATS = ['Acro', 'Ninja', 'Chase Tag', 'Kraft & Sprung', 'Parkour', 'Speed Parkour', 'Zusatzaufgaben'];
export const DEF_SEMESTER = { name: 'Herbstsemester 2026', from: '2026-08-24', to: '2026-12-18' };

export const COMP = [
  { cat: 'Organisationsrahmen', rows: ['mich in einer Reihe aufstellen & bei Übungen aufmerksam sein', 'mein Team anfeuern und motivieren', 'mich an Regeln halten', 'die Sicherheitsaspekte der einzelnen Sportarten wiedergeben'] },
  { cat: 'Ninja Warrior', rows: ['ninjaspezifische Hindernisse absolvieren', 'meinen Schwung kontrollieren', 'sicher abspringen und sicher landen', 'einen Dismount von einer Stange', 'spezifische Ninjatechniken (z. B. Mikados)'] },
  { cat: 'Tricking Floor', rows: ['beidbeinig ins Trampolin springen'] },
  { cat: 'World Chase Tag', rows: ['World-Chase-Tag-Grundtechniken umsetzen', 'spieltechnische Strategien anwenden'] },
  { cat: 'Parkour', rows: ['einen Präzisprung', 'einen einfachen Parkourrun zusammenstellen', 'die Parkourrolle', 'Basic Parkourskills (z. B. Speed Step)'] },
  { cat: 'Trampolin & Airbag', rows: ['Basisskills im Trampolin', 'den Sicherheitsstopp am Trampolin', 'Basicsprünge in den Airbag & die Landung im Airbag kontrollieren'] }
];
export const GL = { 1: '✓', 2: '☺', 3: '😐', 4: '☹' };
export const LEVELS = ['Basis', 'Mittel', 'Fortgeschritten', 'Alle Stufen'];
