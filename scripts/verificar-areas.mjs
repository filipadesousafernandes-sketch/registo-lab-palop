// Verifica as áreas (lentes sobre o laboratório clínico; corre com npm run verificar): campo areas nos dados, linha «Área»,
// vistas #pais/<país>/area/<área> (conteúdo filtrado e mensagens de área vazia) nas quatro línguas, etiquetas nos cartões,
// filtro das Oportunidades, Metodologia e ausência de páginas ou menu de áreas.
// Sem argumento verifica dist/index.html; com um endereço verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), SN = ler('sinais.json').sinais, RD = ler('radar.json').itens, GL = ler('global-local.json').entradas, OP = ler('oportunidades.json'), I = ler('i18n.json').ui;
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const AREAS = ['rede', 'mi', 'dt', 'dnt', 'dig'], LS = ['pt', 'fr', 'en', 'es'];
let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}
const D = c => [...c.docs, ...c.acts], tem = (x, a) => x.areas.includes(a);

igual('areas válidas em todos os itens', [...P.flatMap(D), ...SN, ...RD, ...GL, ...OP.abertas, ...OP.arquivo].filter(x => !Array.isArray(x.areas) || x.areas.some(a => !AREAS.includes(a)) || new Set(x.areas).size !== x.areas.length).map(x => x.id || x.t || x.titulo), []);

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
const erros = [];
page.on('pageerror', e => erros.push(e.message));
const estado = () => page.evaluate(() => ({hash: location.hash, sec: [...document.querySelectorAll('#p-secs [aria-current]')].map(a => a.dataset.ps), area: [...document.querySelectorAll('#p-areas [aria-current]')].map(a => a.dataset.pa), corpo: [document.querySelector('#p-corpo > .psec').dataset.psec || null, document.querySelector('#p-corpo > .psec').dataset.parea || null]}));

// Vistas de área: 4 línguas × 6 países × 5 áreas
let vazias = 0;
for (const l of LS) {
  await page.goto('about:blank');
  await page.goto(BASE + (l === 'pt' ? '' : '?lang=' + l) + '#pais/angola/area/rede');
  for (const c of P) for (const a of AREAS) {
    const r = `${l} · ${c.k} · ${a}`;
    await page.evaluate(h => { location.hash = h; }, `pais/${c.k}/area/${a}`);
    await page.waitForFunction(([k, x]) => document.querySelector(`#p-corpo [data-parea="${x}"]`) && document.querySelector(`#p-areas a[href="#pais/${k}/area/${x}"]`), [c.k, a]);
    const v = await page.evaluate(() => {
      const q = s => document.querySelector('#p-corpo ' + s), bl = x => q(`[data-pab="${x}"]`), vz = x => bl(x).querySelector('[data-pavazio]')?.textContent ?? null;
      return {linha: [...document.querySelectorAll('#p-areas a')].map(e => e.textContent), blocos: [...document.querySelectorAll('#p-corpo [data-pab]')].map(e => e.dataset.pab), caixa: [q('[data-pacx] h3').textContent, q('[data-pacx] p').textContent],
        docs: [...bl('doc').querySelectorAll('[data-pd] h4')].map(e => e.firstChild.textContent), sinais: [...bl('sinal').querySelectorAll('[data-sid]')].map(e => e.dataset.sid), radar: bl('radar').querySelectorAll('[data-ri]').length,
        etiquetas: [...document.querySelectorAll('#p-corpo [data-pd], #p-corpo [data-sid], #p-corpo [data-ri]')].map(e => [...e.querySelectorAll('.atag')].map(x => x.dataset.area)),
        vazio: [vz('doc'), vz('sinal'), vz('radar')], op: [q('.paop a').textContent, q('.paop a').getAttribute('href')], titulo: q('h2').textContent};
    });
    const nomeP = l === 'pt' ? c.n : c['n_' + l] || c.n;
    const d = D(c).filter(x => tem(x, a)), s = SN.filter(x => x.paises.includes(c.k) && tem(x, a)), rd = RD.filter(x => x.pais === c.k && tem(x, a));
    const msg = (q, L) => L.length ? null : I['ar.v.' + q][l].replace('{p}', nomeP);
    igual(`${r}: linha «Área»`, v.linha, AREAS.map(x => I['ar.n.' + x][l]));
    igual(`${r}: título`, v.titulo, I['ar.n.' + a][l] + ' · ' + nomeP);
    igual(`${r}: caixa «O laboratório nesta área»`, v.caixa, [I['ar.caixa'][l], I['ar.d.' + a][l]]);
    igual(`${r}: blocos`, v.blocos, ['doc', 'sinal', 'radar']);
    igual(`${r}: documentos`, v.docs.sort(), d.map(x => x.t).sort());
    igual(`${r}: sinais (primeiro os do país)`, v.sinais, [...s.filter(x => x.paises.length === 1), ...s.filter(x => x.paises.length > 1)].map(x => x.id));
    igual(`${r}: Radar`, v.radar, rd.length);
    igual(`${r}: todos os cartões têm a etiqueta da área`, v.etiquetas.every(x => x.includes(a)), true);
    igual(`${r}: mensagens de área vazia`, v.vazio, [msg('doc', d), msg('sinal', s), msg('radar', rd)]);
    igual(`${r}: ligação às Oportunidades`, v.op, [I['ar.op'][l], '#oportunidades/area/' + a]);
    igual(`${r}: estado das linhas`, await estado(), {hash: `#pais/${c.k}/area/${a}`, sec: [], area: [a], corpo: [null, a]});
    if (v.vazio.some(Boolean)) vazias++;
  }
}
igual('Há áreas vazias para testar', vazias > 0, true);
igual('Mensagem de área vazia (PT)', I['ar.v.doc'].pt.replace('{p}', 'Angola'), 'Nenhum documento identificado nesta área para Angola. Falta de informação pública, não ausência confirmada.');

// Cliques: secção → área → secção; endereço direto, área inválida, mudança de língua
await page.goto('about:blank');
await page.goto(BASE + '#pais/guine-bissau/registo');
igual('Secção aberta: nenhuma área ativa', await estado(), {hash: '#pais/guine-bissau/registo', sec: ['registo'], area: [], corpo: ['registo', null]});
igual('A secção Registo mostra os documentos de todas as áreas', await page.$$eval('#p-corpo [data-pd]', l => l.length), D(P.find(c => c.k === 'guine-bissau')).length);
await page.click('[data-pa="dt"]'); await page.waitForSelector('[data-parea="dt"]');
igual('Clicar numa área sai da secção', await estado(), {hash: '#pais/guine-bissau/area/dt', sec: [], area: ['dt'], corpo: [null, 'dt']});
igual('Cores da linha de áreas', await page.evaluate(() => [getComputedStyle(document.getElementById('p-areas')).backgroundColor, getComputedStyle(document.querySelector('#p-areas [aria-current]')).backgroundColor]), ['rgb(51, 51, 51)', 'rgb(242, 194, 48)']);
await page.click('.langs [data-lang="fr"]'); await page.waitForSelector('[data-parea="dt"]');
igual('Mudar de língua mantém a área', await estado(), {hash: '#pais/guine-bissau/area/dt', sec: [], area: ['dt'], corpo: [null, 'dt']});
await page.click('[data-ps="sinais"]'); await page.waitForSelector('[data-psec="sinais"]');
igual('Clicar numa secção sai da área', await estado(), {hash: '#pais/guine-bissau/sinais', sec: ['sinais'], area: [], corpo: ['sinais', null]});
for (const h of ['#pais/angola/area/xyz', '#pais/angola/area']) {
  await page.goto('about:blank'); await page.goto(BASE + h);
  igual(`${h} abre a Visão geral`, (await estado()).hash, '#pais/angola/visao-geral');
}

// Oportunidades filtradas por área; o endereço simples volta a mostrar todas
const hoje = await page.evaluate(() => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); });
const ab = OP.abertas.filter(o => o.prazo === 'continuo' || o.prazo >= hoje), ids = () => page.$$eval('#op-lista [data-op]', l => l.map(e => e.dataset.op).sort());
for (const a of AREAS) {
  await page.goto('about:blank'); await page.goto(BASE + '#oportunidades/area/' + a);
  await page.waitForSelector('#op-filtros [data-of="a"]');
  igual(`Oportunidades na área ${a}`, [await ids(), await page.$eval('#op-filtros [data-of="a"][aria-pressed="true"]', e => e.dataset.v)], [ab.filter(o => tem(o, a)).map(o => o.id).sort(), a]);
}
await page.evaluate(() => { location.hash = 'oportunidades'; });
await page.waitForFunction(() => document.querySelector('#op-filtros [data-of="a"][aria-pressed="true"]').dataset.v === '');
igual('Oportunidades sem filtro', await ids(), ab.map(o => o.id).sort());

// Etiquetas nos cartões das páginas por tema
await page.goto(BASE + '#tema/sinais'); await page.waitForSelector('#s-cards .card');
igual('Etiquetas nos sinais', await page.$$eval('#s-cards .card', l => l.map(e => [e.dataset.sid, [...e.querySelectorAll('.atag')].map(x => x.dataset.area)])), SN.map(s => [s.id, s.areas]));
await page.goto(BASE + '#global-local'); await page.waitForSelector('#g-cards .gcard');
igual('Etiquetas em «Do global ao local»', await page.$$eval('#g-cards .gcard', l => l.map(e => [e.id.slice(2), [...e.querySelectorAll('.atag')].map(x => x.dataset.area)]).sort()), GL.map(e => [e.id, e.areas]).sort());

// Metodologia; sem páginas nem menu de áreas
await page.goto(BASE + '#areas'); await page.waitForSelector('#met-areas');
igual('Metodologia: definições das cinco áreas', await page.$$eval('#met-areas dt', l => l.map(e => [e.textContent, e.nextElementSibling.textContent])), AREAS.map(a => [I['ar.n.' + a].pt, I['ar.d.' + a].pt + (a === 'dig' ? ' ' + I['ar.m.dig'].pt : '')]));
igual('Sem áreas no menu', await page.$$eval('header a', l => l.map(a => a.getAttribute('href')).filter(h => /area/.test(h || ''))), []);

// Telemóvel
await page.setViewportSize({width: 390, height: 844});
await page.goto('about:blank'); await page.goto(BASE + '#pais/mocambique/area/dnt');
await page.waitForSelector('[data-parea="dnt"]');
igual('Sem deslocamento horizontal no telemóvel', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

igual('Erros de JavaScript na página', erros, []);
await browser.close();
console.log(`Áreas: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.slice(0, 40).join('\n')); process.exitCode = 1; }
