// Verifica a página de abertura (#inicio) contra data/ (corre com npm run verificar).
// Mapa: seis PALOP a amarelo; nomes visíveis, dentro do mapa, sem sobreposições e sem tapar terra
// (em ecrã largo e em telemóvel). Cartões e blocos com números iguais aos dados. Ligações antigas.
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), AT = ler('atores.json'), SN = ler('sinais.json'), SY = ler('sistemas.json'), SITE = ler('site.json');
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const REV = (readFileSync('src/template.html', 'utf8').match(/const REV='(\d{4}-\d{2}-\d{2})'/) || [])[1];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const longa = s => { const [a, m, d] = s.split('-'); return `${+d} de ${MES[m - 1]} de ${a}`; };

let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const erros = [];

// Medição dos nomes no SVG: caixas em unidades do mapa, área do viewBox e terra por baixo de cada caixa
const medir = () => {
  const svg = document.getElementById('i-map'), vb = svg.viewBox.baseVal, pt = svg.createSVGPoint();
  const paths = [...svg.querySelectorAll('path')];
  return [...svg.querySelectorAll('.mk')].map(mk => {
    const t = mk.querySelector('text'), b = t.getBBox(), cs = getComputedStyle(t);
    let terra = false;
    for (let i = 0; i <= 10 && !terra; i++) for (let j = 0; j <= 4 && !terra; j++) {
      pt.x = b.x + b.width * i / 10; pt.y = b.y + b.height * j / 4;
      if (paths.some(p => p.isPointInFill(pt))) terra = true;
    }
    const l = mk.querySelector('line');
    return {k: mk.dataset.ik, x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height, vis: b.width > 0 && cs.visibility !== 'hidden' && cs.display !== 'none',
      terra, vb: [vb.x, vb.y, vb.x + vb.width, vb.y + vb.height], linha: [+l.getAttribute('x1'), +l.getAttribute('y1'), +l.getAttribute('x2'), +l.getAttribute('y2')]};
  });
};
const sobrepoe = (a, b) => !(a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1);

for (const [vista, vp] of [['ecrã largo', {width: 1400, height: 950}], ['telemóvel', {width: 390, height: 844, isMobile: true, hasTouch: true}]]) {
  const {width, height, ...extra} = vp;
  const page = await browser.newPage({viewport: {width, height}, reducedMotion: 'reduce', ...extra});
  page.on('pageerror', e => erros.push(`${vista}: ${e.message}`));
  await page.goto(BASE);
  await page.waitForSelector('#i-map .mk');
  await page.waitForTimeout(300);
  const r = `[${vista}]`;
  igual(`${r} abre na página de abertura sem âncora`, await page.evaluate(() => [document.body.dataset.view, !document.getElementById('v-inicio').hidden, document.getElementById('tab-inicio').getAttribute('aria-current')]), ['inicio', true, 'page']);
  igual(`${r} «Início» é o primeiro item do menu`, await page.$eval('#menu .mi', a => a.textContent.trim()), 'Início');

  const cor = await page.$$eval('#i-map .pl', l => l.map(p => [p.dataset.ik, getComputedStyle(p).fill, parseFloat(getComputedStyle(p).strokeWidth)]));
  igual(`${r} os seis PALOP estão a amarelo, com contorno`, cor.map(c => [c[0], c[1], c[2] >= 2]).sort(), P.map(c => [c.k, 'rgb(242, 194, 48)', true]).sort());

  const M = await page.evaluate(medir);
  igual(`${r} seis nomes visíveis`, M.filter(m => m.vis).map(m => m.k).sort(), P.map(c => c.k).sort());
  igual(`${r} nomes dentro da área do mapa`, M.filter(m => m.x0 < m.vb[0] || m.y0 < m.vb[1] || m.x1 > m.vb[2] || m.y1 > m.vb[3]).map(m => m.k), []);
  const pares = [];
  for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) if (sobrepoe(M[i], M[j])) pares.push(M[i].k + ' × ' + M[j].k);
  igual(`${r} nomes sem sobreposições`, pares, []);
  igual(`${r} nomes não tapam nenhum país`, M.filter(m => m.terra).map(m => m.k), []);
  const geo = JSON.parse(readFileSync('data/africa-geo.json', 'utf8'));
  igual(`${r} cada linha parte do país`, M.map(m => [m.k, m.linha.slice(0, 2)]), M.map(m => [m.k, geo.find(g => g.id === P.find(c => c.k === m.k).id).c]));

  // Cartões: no ecrã largo por passagem do rato; no telemóvel por toque (o primeiro toque não sai da página)
  for (const c of P) {
    if (vista === 'telemóvel') await page.tap(`#i-map .mk[data-ik="${c.k}"] text`);
    else await page.hover(`#i-map .mk[data-ik="${c.k}"] text`);
    await page.waitForTimeout(60);
    const card = await page.$eval('#i-card', e => ({vis: !e.hidden, k: e.dataset.k, nome: e.querySelector('b').textContent,
      docs: e.querySelector('[data-cn="docs"]').textContent, atores: e.querySelector('[data-cn="atores"]').textContent,
      dest: e.querySelector('[data-cn="dest"]').textContent, link: e.querySelector('a').getAttribute('href'), hash: location.hash}));
    const docs = c.docs.length + c.acts.length, at = new Set(AT.ligacoes.filter(l => l.pais === c.k).map(l => l.ator)).size;
    igual(`${r} cartão de ${c.n}`, card, {vis: true, k: c.k, nome: c.n, docs: `${docs} documentos no registo`, atores: `${at} atores com ligação`, dest: SITE.destaques[c.k], link: '#pais/' + c.k + '/visao-geral', hash: ''});
  }
  if (vista === 'telemóvel') igual(`${r} cartão por baixo do mapa`, await page.$eval('#i-card', e => getComputedStyle(e).position), 'static');
  await page.close();
}

// Blocos, rodapé, novidades e ligações antigas (ecrã largo)
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
page.on('pageerror', e => erros.push(e.message));
await page.goto(BASE);
await page.waitForSelector('#i-nums .inum');
const RD = JSON.parse(readFileSync('data/radar.json', 'utf8'));
const nums = await page.$$eval('#i-nums .inum', l => l.map(b => [b.dataset.in, b.querySelector('b').textContent, b.getAttribute('href')]));
igual('«Em números»: só números descritivos, calculados a partir dos dados', nums, [
  ['paises', String(P.length), '#palop'], ['docs', String(P.reduce((s, c) => s + c.docs.length + c.acts.length, 0)), '#tema/registo'],
  ['sinais', String(SN.sinais.length), '#tema/sinais'], ['radar', String(RD.itens.length), '#radar']]);
const rev = [REV, SN.revisto, AT.revisto, SY.revisto].sort().pop();
igual('Rodapé escuro com a última atualização', await page.$eval('.ifoot [data-atu]', e => e.textContent), `Última atualização: ${longa(rev)}`);
igual('Rodapé geral escondido na abertura', await page.$eval('footer.band', e => getComputedStyle(e).display), 'none');
igual('Novidades com o mês', await page.$eval('#i-nov-t', e => e.textContent), `O que mudou em ${SITE.novidades.mes}`);
{ const R = RD.itens.slice().sort((p, q) => q.data.localeCompare(p.data));
  const dd = s => s.split('-').reverse().join('.'), pn = k => k === 'regional' ? 'Regional' : P.find(c => c.k === k).n;
  igual('Novidades: linhas do mês e 3 itens mais recentes do Radar', await page.$$eval('#i-nov-l li', l => l.map(x => x.textContent)), [...SITE.novidades.itens, ...R.slice(0, 3).map(x => `${dd(x.data)} · Radar: ${x.titulo} · ${pn(x.pais)}`)]); }
igual('Seis cartões de país e o cartão PALOP', await page.$$eval('#e-paises .ecard', l => l.map(a => [a.dataset.ep, a.getAttribute('href'), !!a.querySelector('svg.sil')])), P.map(c => [c.k, '#pais/' + c.k + '/visao-geral', true]));
igual('Frases do início descritivas (sem «sem», «não», «ausência», «falta»)', P.filter(c => /(sem|não|ausência|falta)/i.test(c.frase_inicio || '')).map(c => c.k), []);

const sinal = SN.sinais[0].id, ator = AT.atores[0].id, sist = SY.paises[0].k;
const ligacoes = [
  ['#inicio', 'inicio', null], ['#registo', 'registo', null], ['#atores', 'atores', null], ['#sistemas', 'sistemas', null], ['#sinais', 'sinais', null], ['#radar', 'sinais', null], ['#palop', 'palop', null], ['#metodologia', 'metodologia', null],
  ...P.map(c => ['#' + c.k, 'registo', () => document.querySelector('#ficha h3').textContent]),
  ['#s-' + sinal, 'sinais', () => !!document.getElementById(location.hash.slice(1))],
  ['#a-' + ator, 'atores', () => document.querySelector('.asum b').textContent],
  ['#sistemas-' + sist, 'sistemas', () => document.querySelector('[data-yp][aria-pressed=true]').dataset.yp]];
for (const [h, v, f] of ligacoes) {
  await page.goto(BASE + h);
  await page.waitForTimeout(150);
  const s = await page.evaluate(fs => ({view: document.body.dataset.view, vis: !document.getElementById('v-' + document.body.dataset.view).hidden, x: fs ? eval('(' + fs + ')')() : null}), f ? f.toString() : null);
  const esperado = h.startsWith('#s-') ? true : h.startsWith('#a-') ? AT.atores[0].nome : h.startsWith('#sistemas-') ? sist : P.some(c => '#' + c.k === h) ? P.find(c => '#' + c.k === h).n : null;
  igual(`Ligação ${h}`, s, {view: v, vis: true, x: esperado});
}
await page.close();
igual('Erros de JavaScript na página', erros, []);
await browser.close();
console.log(`Início: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
