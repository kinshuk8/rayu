// A theme is a full set of choices, not only colours. Anything a theme doesn't
// mention comes from BASE, and anything the writer changes sits on top.
export const FONTS = {
  quattro: { name: 'iA Writer Quattro', css: '"iA Writer Quattro","Tiro Telugu",ui-monospace,monospace' },
  literata: { name: 'Literata', css: '"Literata Variable","Tiro Telugu",Georgia,serif' },
  atkinson: { name: 'Atkinson Hyperlegible', css: '"Atkinson Next","Tiro Telugu",system-ui,sans-serif' },
  courier: { name: 'Courier Prime', css: '"Courier Prime","Tiro Telugu",Courier,monospace' },
  jetbrains: { name: 'JetBrains Mono', css: '"JetBrains Mono Variable","Tiro Telugu",Menlo,monospace' },
  fell: { name: 'IM Fell English', css: '"IM Fell English","Tiro Telugu","Hoefler Text",serif' },
  system: { name: 'System', css: 'system-ui,"Tiro Telugu",sans-serif' },
  tiro: { name: 'Tiro Telugu', css: '"Tiro Telugu","Literata Variable",Georgia,serif' },
};
export const fontCSS = (f) => FONTS[f]?.css || `"${String(f).replace(/["\\;{}]/g, '')}",system-ui,sans-serif`;
export const PAPERS = { none: { name: 'No page' }, a4: { name: 'A4', w: 210, h: 297 }, letter: { name: 'US Letter', w: 215.9, h: 279.4 }, a5: { name: 'A5', w: 148, h: 210 }, trade: { name: 'Trade paperback', w: 152.4, h: 228.6 }, custom: { name: 'Custom size' } };

export const BASE = {
  dark: false, paper: '#ffffff', ink: '#1c1d1f', accent: '#2563c4', desk: '#e4e6e8',
  font: 'quattro', size: 13, lead: 1.65, chars: 66, page: 'none', pw: 160, ph: 240, margin: 25, zoom: 110,
  indent: false, justify: false, numbers: false, tint: false, letters: 'fade', caret: 'bar', typewriter: false, carriage: false, worn: false, focus: 'off', marks: false, picture: '', dim: 20,
};
export const THEMES = {
  plain: { name: 'Plain', who: 'Everyday writing' },
  night: { name: 'Night', who: 'The same, in the dark', dark: true, paper: '#1b1c1e', ink: '#d7d7d4', accent: '#8db0ee', desk: '#121314' },
  novel: { name: 'Novelist', who: 'Long chapters, set like a book', paper: '#fcfcfa', ink: '#262421', accent: '#3d6b52', desk: '#dfe1de', font: 'literata', size: 11.5, lead: 1.6, page: 'trade', margin: 19, zoom: 135, indent: true, justify: true, letters: 'ink' },
  screen: { name: 'Screenwriter', who: 'Scripts and treatments', ink: '#161616', accent: '#8f1f1f', desk: '#c6cacd', font: 'courier', size: 12, lead: 1.35, page: 'letter', margin: 25.4, letters: 'none' },
  coder: { name: 'Coder', who: 'Docs, readmes and notes', dark: true, paper: '#14181f', ink: '#c7d0dc', accent: '#e2b86b', desk: '#0e1116', font: 'jetbrains', size: 11, lead: 1.7, chars: 84, numbers: true, tint: true, caret: 'block', letters: 'none', marks: true },
  chronicle: { name: 'Chronicle', who: 'Larpers, lore and campaign letters', paper: '#e9dec4', ink: '#2e2015', accent: '#94201a', desk: '#4a3b2c', font: 'fell', size: 14, lead: 1.5, page: 'a5', margin: 20, zoom: 135, letters: 'ink' },
  typewriter: { name: 'Typewriter', who: 'First drafts, no looking back', paper: '#f5f5f1', ink: '#25282b', accent: '#a1262a', desk: '#6d7775', font: 'courier', size: 12, lead: 1.5, page: 'a4', margin: 25, zoom: 125, letters: 'typed', typewriter: true, carriage: true, worn: true },
  late: { name: 'Late', who: 'Dim and warm, for 2 a.m.', dark: true, paper: '#000000', ink: '#a8977c', accent: '#d08a4c', desk: '#000000', font: 'atkinson', size: 14, lead: 1.75, chars: 60, letters: 'fade' },
};
export const LETTERS = { none: 'Plain', fade: 'Fade', ink: 'Wet ink', typed: 'Struck', phosphor: 'Phosphor' };
export const CARETS = { bar: 'Bar', block: 'Block', under: 'Line' };
export const FOCUS = { off: 'Off', sentence: 'Sentence', paragraph: 'Paragraph' };
