// Páginas «Sobre» e «Privacidade», rodapé, licença, contacto, segurança (CSP, referrer, security.txt) e ausência de pedidos a terceiros.
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync, readdirSync, existsSync, statSync} from 'fs';
import {resolve, join} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const I = JSON.parse(readFileSync('data/i18n.json', 'utf8')).ui, MAIL = JSON.parse(readFileSync('data/site.json', 'utf8')).contacto;
let n = 0; const dif = [];
const igual = (o, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) dif.push(`${o}\n  página: ${JSON.stringify(a)}\n  esperado: ${JSON.stringify(b)}`); };

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const ctx = await browser.newContext({viewport: {width: 1300, height: 900}, reducedMotion: 'reduce'});
await ctx.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.effectiveDirective + ' ' + e.blockedURI)); });
const page = await ctx.newPage();
const erros = [], fora = new Set(), origem = new URL(BASE).origin;
page.on('pageerror', e => erros.push(e.message));
page.on('request', r => { const u = r.url(); if (!/^(data|blob|file|about):/.test(u) && new URL(u).origin !== origem) fora.add(u); });

const LIG = '#sobre #metodologia #privacidade #como-citar'.split(' ');
const violacoes = [];
for (const l of ['pt', 'fr', 'en', 'es']) {
  const q = l === 'pt' ? '' : '?lang=' + l, T = k => I[k][l], CC = 'https://creativecommons.org/licenses/by/4.0/deed.' + l;
  await page.goto('about:blank'); await page.goto(BASE + q + '#sobre');
  await page.waitForSelector('#sb-corpo section');
  const s = await page.evaluate(() => ({vis: !document.getElementById('v-sobre').hidden, t: document.title, h: [...document.querySelectorAll('#sb-corpo h3')].map(e => e.textContent), dest: document.querySelector('#sb-corpo .dest').textContent,
    mail: [...document.querySelectorAll('#sb-corpo a[href^="mailto:"]')].map(a => a.getAttribute('href')), lic: [...document.querySelectorAll('#licenca a')].map(a => a.href), just: getComputedStyle(document.querySelector('#sb-corpo section p')).textAlign}));
  igual(`[${l}] Sobre`, s, {vis: true, t: 'Lab PALOP · ' + T('sb.titulo'), h: ['sb.oque.t', 'sb.quem.t', 'au.titulo', 'sb.atu.t', 'sb.cit.t', 'sb.reu.t', 'sb.con.t'].map(T), dest: T('sb.dest'), mail: ['mailto:' + MAIL], lic: [CC], just: 'justify'});
  igual(`[${l}] Rodapé`, await page.$eval('footer [data-flinks]', e => [[...e.querySelectorAll('a')].map(a => a.getAttribute('href')), e.querySelector('[data-atu]').textContent.length > 20]), [[...LIG, CC], true]);
  await page.goto(BASE + q + '#privacidade');
  await page.waitForSelector('#v-privacidade:not([hidden]) .pv3');
  const p = await page.evaluate(() => ({t: document.title, c: [...document.querySelectorAll('.pv3 h3')].map(e => e.textContent), h: [...document.querySelectorAll('#pv-corpo .sbx h3')].map(e => e.textContent), a: [...document.querySelectorAll('#pv-corpo a')].map(a => a.getAttribute('href'))}));
  igual(`[${l}] Privacidade`, p, {t: 'Lab PALOP · ' + T('pv.titulo'), c: [1, 2, 3].map(i => T(`pv.c${i}.t`)), h: ['pv.alo.t', 'pv.dom.t', 'pv.msg.t', 'pv.dir.t'].map(T), a: ['https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement', 'mailto:' + MAIL]});
  igual(`[${l}] Rodapé da abertura`, await page.$eval('.ifoot [data-flinks]', e => [...e.querySelectorAll('a')].map(a => a.getAttribute('href'))), [...LIG, CC]);
  for (const h of ['#inicio', '#palop', '#pais/guine-bissau/visao-geral', '#pais/mocambique/indicadores', '#pais/angola/sistema', '#tema/registo', '#tema/atores', '#tema/sistemas', '#tema/sinais', '#radar', '#global-local', '#oportunidades', '#metodologia', '#lacunas']) { await page.goto(BASE + q + h); await page.waitForTimeout(60); }
  violacoes.push(...await page.evaluate(() => window.__csp));
}
igual('Declaração, citação e licença: endereços próprios na página Sobre', await (async () => { const o = []; for (const h of ['#declaracao-interesses', '#como-citar', '#licenca']) { await page.goto(BASE + h); o.push(await page.evaluate(h => document.body.dataset.view + ' ' + !!document.querySelector(h).getBoundingClientRect().height, h)); } return o; })(), ['sobre true', 'sobre true', 'sobre true']);

// O que a página Privacidade afirma: sem cookies, sem armazenamento, sem formulários, sem pedidos a terceiros
igual('Sem cookies', await ctx.cookies(), []);
igual('Sem armazenamento no navegador', await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
igual('Sem formulários', await page.$$eval('form, input, textarea', l => l.length), 0);
igual('Sem pedidos a terceiros', [...fora], []);
igual('Tipos de letra incluídos e carregados', await page.evaluate(async () => { await document.fonts.ready; return ['300 16px "Source Sans 3"', '600 16px "Source Sans 3"', '500 30px "Oswald"'].map(f => document.fonts.check(f)).concat([...document.fonts].map(f => f.status)); }), [true, true, true, 'loaded', 'loaded']);

// Segurança
const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', e => e.content);
igual('CSP: nada por defeito, scripts só por hash, sem terceiros', [/^default-src 'none'/.test(csp), /script-src 'sha256-/.test(csp), /unsafe-eval|https?:|\*/.test(csp), /script-src[^;]*unsafe-inline/.test(csp), /base-uri 'none'/.test(csp), /form-action 'none'/.test(csp)], [true, true, false, false, true, true]);
igual('CSP sem bloqueios nas páginas do site', violacoes, []);
igual('CSP bloqueia um script injetado', await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__mau=1'; document.body.appendChild(s); return window.__mau === undefined; }), true);
igual('Referrer', await page.$eval('meta[name="referrer"]', e => e.content), 'strict-origin-when-cross-origin');
const sec = process.argv[2] ? await (await fetch(new URL('/.well-known/security.txt', BASE))).text() : readFileSync('dist/.well-known/security.txt', 'utf8');
igual('security.txt: contacto', sec.includes('Contact: mailto:' + MAIL), true);
igual('security.txt: validade a mais de 30 dias (renovar em scripts/construir.mjs)', new Date(sec.match(/Expires: (\S+)/)[1]) - Date.now() > 30 * 864e5, true);
igual('Erros de JavaScript', erros, []);
await browser.close();

// Contacto antigo e referências retiradas não aparecem em lado nenhum do que é publicado, nem nas instruções locais
const ANT = new RegExp(['desousa' + '_github', 'triangula[rç]', 'SE' + 'GIB', 'Ibero-?americ'].join('|'), 'i'), lista = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? lista(p) : [p]; });
igual('Sem o contacto antigo nem as referências retiradas', [...['src', 'data', 'dist'].flatMap(lista), 'CLAUDE.md'].filter(f => existsSync(f) && !f.endsWith('.woff2') && ANT.test(readFileSync(f, 'utf8'))), []);

console.log(`Páginas e segurança: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
