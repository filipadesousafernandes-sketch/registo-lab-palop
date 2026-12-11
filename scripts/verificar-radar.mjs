// Verifica a secção «Radar» de Sinais e tendências contra data/radar.json e data/sinais.json (corre com npm run verificar).
// Cada item com leitura, país e ligação certos; filtros com o número certo de itens; ligações «reforça» para sinais
// que existem; «N itens no Radar» nos cartões; subnavegação e âncoras.
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), SN = ler('sinais.json'), SR = ler('radar.json');
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const nomeP = k => k === 'regional' ? 'Regional' : P.find(c => c.k === k).n;
const LEIT = {'Investigação': 'rt-inv', 'Quem decide': 'rt-dec', 'Terreno': 'rt-ter'};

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
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
const erros = [];
page.on('pageerror', e => erros.push(e.message));

// Dados de partida
igual('Todos os campos «sinal» apontam para sinais existentes', SR.itens.filter(x => x.sinal && !SN.sinais.some(s => s.id === x.sinal)).map(x => x.titulo), []);
igual('Leituras válidas', SR.itens.filter(x => !LEIT[x.leitura]).map(x => x.titulo), []);
igual('Tipos de fonte válidos', SR.itens.filter(x => !['imprensa', 'institucional', 'parceiro', 'científica', 'rede social'].includes(x.tipo)).map(x => x.titulo), []);
igual('Países válidos', SR.itens.filter(x => x.pais !== 'regional' && !P.some(c => c.k === x.pais)).map(x => x.titulo), []);

await page.goto(BASE + '#radar');
await page.waitForSelector('#r-lista .ritem');
igual('#radar abre a aba Radar', await page.evaluate(() => [document.body.dataset.view, !document.getElementById('sp-radar').hidden, document.getElementById('sp-sinais').hidden, document.querySelector('.subnav a[aria-current=true]').textContent]), ['sinais', true, true, 'Radar']);
igual('Subnavegação', await page.$$eval('.subnav a', l => l.map(a => a.textContent)), ['Sinais', 'Radar', 'Do global ao local']);

// Cada item: leitura, país, título, ligação à fonte e «reforça»
const itens = await page.$$eval('#r-lista .ritem', l => l.map(a => ({
  i: +a.dataset.ri, tag: a.querySelector('.rtag').textContent, cls: [...a.querySelector('.rtag').classList].find(c => c.startsWith('rt-')),
  pais: a.querySelector('.rpais').textContent, titulo: a.querySelector('h3').textContent, resumo: a.querySelector('.rbody p').textContent,
  fonte: [a.querySelector('.rsrc').textContent, a.querySelector('.rsrc').getAttribute('href')],
  ref: a.querySelector('.rref') ? [a.querySelector('.rref').textContent, a.querySelector('.rref').getAttribute('href')] : null,
  dia: a.querySelector('.rdate b').textContent, tipo: a.querySelector('.rtipo') ? a.querySelector('.rtipo').textContent : null, arquivo: !!a.closest('details')})));
igual('Número de itens', itens.length, SR.itens.length);
const ordem = SR.itens.map((x, i) => ({...x, i})).sort((p, q) => q.data.localeCompare(p.data) || p.i - q.i);
igual('Ordem cronológica inversa', itens.map(x => x.i), ordem.map(x => x.i));
const [ra, rm, rd] = SR.revisto.split('-').map(Number), lim = SR.arquivo_antes || `${rm === 1 ? ra - 1 : ra}-${String(rm === 1 ? 12 : rm - 1).padStart(2, '0')}-${String(rd).padStart(2, '0')}`;
for (const v of itens) {
  const x = SR.itens[v.i], s = x.sinal && SN.sinais.find(y => y.id === x.sinal);
  igual(`Item «${x.titulo}»`, {tag: v.tag, cls: v.cls, pais: v.pais, titulo: v.titulo, resumo: v.resumo, fonte: v.fonte, ref: v.ref, dia: v.dia, tipo: v.tipo, arquivo: v.arquivo},
    {tag: x.leitura, cls: LEIT[x.leitura], pais: nomeP(x.pais), titulo: x.titulo, resumo: x.resumo, fonte: [x.fonte.nome + ' →', x.fonte.url],
      ref: s ? ['reforça: ' + s.titulo, '#s-' + s.id] : null, dia: String(+x.data.slice(8)), tipo: x.tipo, arquivo: x.data < lim});
}
igual('Arquivo agrupado por mês', await page.$$eval('#r-lista details', l => l.map(d => d.dataset.mes)), [...new Set(ordem.filter(x => x.data < lim).map(x => x.data.slice(0, 7)))]);
igual('Nota de âmbito', await page.$eval('section[aria-labelledby="r-met-h"]', e => e.textContent.includes('Inclui apenas diagnóstico laboratorial; o diagnóstico por imagem não é abrangido.')), true);
igual('Arquivo fechado por defeito', await page.$$eval('#r-lista details', l => l.every(d => !d.open)), true);
igual('Atualização no topo', await page.$eval('#r-upd', e => e.textContent), `Atualização de ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][rm - 1]} de ${ra}`);

// Filtros: todas as combinações de país × leitura
const paises = await page.$$eval('[data-rf="p"]', l => l.map(b => b.dataset.v));
const esperadosP = ['', ...P.map(c => c.k), 'regional'];
igual('Botões de país (Todos, os seis países, Regional)', paises, esperadosP);
igual('Botões de leitura', await page.$$eval('[data-rf="l"]', l => l.map(b => b.textContent)), ['Todas', 'Investigação', 'Quem decide', 'Terreno']);
for (const p of esperadosP) for (const l of ['', 'Investigação', 'Quem decide', 'Terreno']) {
  await page.click(`[data-rf="p"][data-v="${p}"]`);
  await page.click(`[data-rf="l"][data-v="${l}"]`);
  const esp = SR.itens.filter(x => (!p || x.pais === p) && (!l || x.leitura === l)).length;
  const vis = await page.evaluate(() => [document.querySelectorAll('#r-lista .ritem').length, !!document.getElementById('r-vazio')]);
  igual(`Filtro país=${p || 'Todos'} leitura=${l || 'Todas'}`, vis, [esp, esp === 0]);
  if (p && l === '' && !SR.itens.some(x => x.pais === p)) igual(`País sem itens (${p}): mensagem própria`, await page.$eval('#r-vazio', e => e.textContent.startsWith('Ainda não há itens no Radar para ')), true);
}
await page.click('[data-rf="p"][data-v=""]');
await page.click('[data-rf="l"][data-v=""]');

// «reforça» abre o sinal; «N itens no Radar» abre o Radar filtrado; limpar filtro
for (const s of SN.sinais) {
  const k = SR.itens.filter(x => x.sinal === s.id).length;
  await page.goto(BASE + '#s-' + s.id);
  await page.waitForTimeout(80);
  const b = await page.evaluate(id => { const c = document.getElementById('s-' + id); const b = c && c.querySelector('[data-rs]'); return [!!c, !document.getElementById('sp-sinais').hidden, b ? b.textContent : null]; }, s.id);
  igual(`Sinal ${s.id}: abre e mostra os itens do Radar`, b, [true, true, k ? `${k} ${k === 1 ? 'item' : 'itens'} no Radar` : null]);
  if (k) {
    await page.click(`#s-${s.id} [data-rs]`);
    await page.waitForFunction(() => location.hash === '#radar' && !document.getElementById('sp-radar').hidden);
    igual(`Radar filtrado por ${s.id}`, await page.evaluate(() => [document.querySelectorAll('#r-lista .ritem').length, !document.getElementById('r-sinal').hidden]), [k, true]);
    await page.click('[data-rclear]');
    igual(`Limpar filtro (${s.id})`, await page.evaluate(() => [document.querySelectorAll('#r-lista .ritem').length, document.getElementById('r-sinal').hidden]), [SR.itens.length, true]);
  }
}
await page.goto(BASE + '#sinais-metodologia');
await page.waitForTimeout(80);
igual('#sinais-metodologia abre a aba Sinais, com a metodologia no fim', await page.evaluate(() => [!document.getElementById('sp-sinais').hidden, !!document.querySelector('#sp-sinais #sinais-metodologia'), document.getElementById('sp-radar').hidden]), [true, true, true]);
await page.goto(BASE + '#radar');
await page.waitForTimeout(80);
await page.click('#tab-temas');
await page.click('#tab-sinais');
await page.waitForTimeout(80);
igual('O separador abre sempre em «Sinais», mesmo depois do Radar', await page.evaluate(() => [location.hash, !document.getElementById('sp-sinais').hidden, document.getElementById('sp-radar').hidden, document.querySelector('.subnav a[aria-current=true]').textContent]), ['#tema/sinais', true, true, 'Sinais']);
igual('Radar explica a recolha', await page.$$eval('section[aria-labelledby="r-met-h"] h3', l => l.map(h => h.textContent)), ['Recolha', 'Verificação e aprovação', 'Leitura', 'Relação com os sinais', 'Sobre o Radar']);

igual('Erros de JavaScript na página', erros, []);
await browser.close();
console.log(`Radar: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
