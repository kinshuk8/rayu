import MarkdownIt from 'markdown-it';
import { stem } from './names.js';
const md = new MarkdownIt({ html: false, linkify: true, typographer: true }).disable('lheading').disable('code');
md.inline.ruler.before('link', 'wiki', (s, silent) => {
  const m = /^\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/.exec(s.src.slice(s.pos)); if (!m) return false;
  if (!silent) { const o = s.push('wiki', '', 0); o.content = m[2] || m[1]; o.meta = m[1].split('#')[0].trim(); } s.pos += m[0].length; return true;
});
md.renderer.rules.wiki = (t, i, _o, env) => env.plain ? md.utils.escapeHtml(t[i].content) : `<a href="#" data-note="${md.utils.escapeHtml(t[i].meta)}">${md.utils.escapeHtml(t[i].content)}</a>`;
md.core.ruler.after('inline', 'tasks', (s) => { s.tokens.forEach((t, i) => { if (t.type !== 'inline' || s.tokens[i - 2]?.type !== 'list_item_open') return; const m = /^\[([ xX])\]\s/.exec(t.content), c = t.children[0]; if (!m || c?.type !== 'text') return; c.content = c.content.slice(4); const k = new s.Token('task', '', 0); k.meta = m[1] !== ' '; t.children.unshift(k); s.tokens[i - 2].attrJoin('class', 'task' + (k.meta ? ' done' : '')); }); });
md.renderer.rules.task = (t, i) => `<input type="checkbox" disabled${t[i].meta ? ' checked' : ''}> `;
const image = md.renderer.rules.image;
md.renderer.rules.image = (t, i, o, env, self) => { if (env.image) t[i].attrSet('src', env.image(t[i].attrGet('src'))); return image(t, i, o, env, self); };
export const body = (text) => text.replace(/^---\n[\s\S]*?\n---(\n|$)/, '').replace(/^<!--[\s\S]*?-->[ \t]*\n?/gm, '');
export const toHTML = (text, env = {}) => md.render(body(text), env);

export function page(path, text, env, fontCSS = '') {
  const title = md.utils.escapeHtml(stem(path));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>
${fontCSS}body{font:12pt/1.65 "Literata Variable",Literata,Charter,Georgia,serif;color:#15191b;max-width:38em;margin:3em auto;padding:0 1.2em}h1,h2,h3{line-height:1.2;margin:1.8em 0 .5em;break-after:avoid}h1{font-size:2em}h2{font-size:1.4em}h3{font-size:1.12em}h1:first-child{margin-top:0}
a{color:#b32626}img{max-width:100%}blockquote{margin:1.2em 0;padding-left:1.1em;border-left:3px solid #b32626}pre,code{font-family:"Courier Prime",Courier,monospace}pre{background:#f1f3f3;padding:1em;white-space:pre-wrap;break-inside:avoid}hr{border:0;border-top:1px solid #9aa3a5;margin:2.4em 25%}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #cfd5d6;padding:.45em .6em;text-align:left}li.task{list-style:none;margin-left:-1.4em}li.done{color:#6b7476}@media print{body{margin:0;max-width:none;padding:0}}</style></head><body>${toHTML(text, env)}</body></html>`;
}
