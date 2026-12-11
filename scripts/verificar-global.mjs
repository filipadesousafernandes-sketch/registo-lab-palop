// Verifica a subtab «Do global ao local» de Sinais e tendências contra data/global-local.json (corre com npm run verificar).
// Ordem dos cartões (decisões da mais recente para a mais antiga, propostas no fim), etiqueta Decisão/Proposta,
// seis células por cartão (vazias com contorno tracejado e «Sem dados públicos identificados», nunca escondidas),
// fontes das células, sinais relacionados que existem, «Ligado a» do lado do sinal, âncoras, grelha de 3/2 colunas,
// parágrafo da metodologia e campos de incerteza dos sinais (só aparecem com texto).
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), SN = ler('sinais.json'), GL = ler('global-local.json');
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;

let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}

// Dados
const ord = [...GL.entradas].sort((p, q) => (p.tipo === 'proposta') - (q.tipo === 'proposta') || q.data.localeCompare(p.data) || p.id.localeCompare(q.id));
igual('Tipos válidos', GL.entradas.filter(e => !['decisao', 'proposta'].includes(e.tipo)).map(e => e.id), []);
igual('Seis países em cada entrada', GL.entradas.filter(e => P.some(c => !(c.k in e.paises)) || Object.keys(e.paises).length !== 6).map(e => e.id), []);
igual('Células com texto têm fonte', GL.entradas.flatMap(e => Object.entries(e.paises).filter(([, x]) => x.texto && !(x.fonte || []).length).map(([k]) => e.id + ' · ' + k)), []);
igual('Sinais relacionados existem', GL.entradas.flatMap(e => e.sinais.filter(s => !SN.sinais.some(x => x.id === s)).map(s => e.id + ' · ' + s)), []);
igual('Sem pontos «por verificar» nem notas para a autora', JSON.stringify(GL).match(/por verificar|Nota para a autora/gi), null);
igual('Incerteza aprovada: campos com as quatro línguas', SN.sinais.filter(s => s.incerteza && ['fr', 'en', 'es'].some(l => !s['incerteza_' + l])).map(s => s.id), []);

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
const erros = [];
page.on('pageerror', e => erros.push(e.message));

await page.goto(BASE + '#global-local');
await page.waitForSelector('#g-cards .gcard');
igual('#global-local abre a subtab', await page.evaluate(() => [document.body.dataset.view, !document.getElementById('sp-global').hidden, document.querySelector('.subnav a[aria-current=true]').textContent]), ['sinais', true, 'Do global ao local']);
igual('Ordem das subtabs', await page.$$eval('.subnav a', l => l.map(a => a.textContent)), ['Sinais', 'Radar', 'Do global ao local']);
igual('Ordem dos cartões', await page.$$eval('.gcard', l => l.map(c => c.id)), ord.map(e => 'g-' + e.id));
igual('Etiquetas', await page.$$eval('.gcard .gtag', l => l.map(e => [e.className, e.textContent])), ord.map(e => [`gtag ${e.tipo}`, e.tipo === 'proposta' ? 'Proposta' : 'Decisão']));
for (const e of ord) {
  const c = await page.$eval('#g-' + e.id, (el) => ({
    titulo: el.querySelector('h3').textContent,
    cel: [...el.querySelectorAll('.gcell')].map(x => ({k: x.dataset.gp, vazio: x.classList.contains('vazio'), texto: x.querySelector('p').textContent, fontes: [...x.querySelectorAll('.gsrc a')].map(a => a.getAttribute('href')), visivel: x.offsetHeight > 0, contorno: getComputedStyle(x).outlineStyle})),
    sinais: [...el.querySelectorAll('.gsin a')].map(a => a.getAttribute('href')),
  }));
  igual(`${e.id}: título`, c.titulo, e.titulo);
  igual(`${e.id}: seis células por ordem, visíveis`, c.cel.map(x => [x.k, x.visivel]), P.map(p => [p.k, true]));
  igual(`${e.id}: células`, c.cel.map(x => [x.vazio, x.texto, x.fontes, x.vazio ? x.contorno : '']),
    P.map(p => { const x = e.paises[p.k]; return x.texto ? [false, x.texto, x.fonte.map(f => f.url), ''] : [true, 'Sem dados públicos identificados', [], 'dashed']; }));
  igual(`${e.id}: sinais relacionados`, c.sinais, e.sinais.map(s => '#s-' + s));
}
igual('Grelha de 3 colunas em ecrã largo', await page.$eval('.ggrid', e => getComputedStyle(e).gridTemplateColumns.split(' ').length), 3);
await page.setViewportSize({width: 390, height: 800});
igual('Grelha de 2 colunas no telemóvel', await page.$eval('.ggrid', e => getComputedStyle(e).gridTemplateColumns.split(' ').length), 2);
await page.setViewportSize({width: 1400, height: 950});

// Do lado do sinal: «Ligado a: <título da entrada>»
await page.goto(BASE + '#sinais');
await page.waitForSelector('#s-cards .card');
for (const s of SN.sinais) {
  const esp = ord.filter(e => e.sinais.includes(s.id));
  igual(`Sinal ${s.id}: «Ligado a»`, await page.$eval('#s-' + s.id, el => { const p = el.querySelector('.glig'); return p ? [p.textContent.split(':')[0], [...p.querySelectorAll('a')].map(a => a.getAttribute('href'))] : null; }),
    esp.length ? ['Ligado a', esp.map(e => '#g-' + e.id)] : null);
}
igual('Blocos de incerteza só quando os campos têm texto', await page.$$eval('#s-cards .card', l => l.map(c => [c.id.slice(2), [...c.querySelectorAll('.blk h4')].filter(h => /ainda não se sabe|mudaria esta leitura/.test(h.textContent)).length])),
  SN.sinais.map(s => [s.id, (s.incerteza ? 1 : 0) + (s.mudaria_leitura ? 1 : 0)]));

// Âncora #g-<id> e metodologia
await page.goto(BASE + '#g-g7');
await page.waitForSelector('#g-g7');
igual('#g-g7 abre a subtab e o cartão', await page.evaluate(() => [!document.getElementById('sp-global').hidden, location.hash]), [true, '#g-g7']);
await page.goto(BASE + '#sinais-metodologia');
await page.waitForSelector('#sinais-metodologia');
igual('Parágrafo da metodologia', await page.$eval('#sinais-metodologia [data-i18n="h150"]', e => e.textContent.startsWith('«Do global ao local» junta decisões tomadas fora dos países')), true);
igual('Erros de JavaScript', erros, []);

await browser.close();
console.log(`Do global ao local: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
