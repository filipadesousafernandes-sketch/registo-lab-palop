// Verifica que os links externos abrem num separador novo (corre com npm run verificar).
// Percorre todos os separadores nas quatro línguas: cada link para outro domínio tem target="_blank",
// rel="noopener noreferrer", a classe .ext (ícone ↗) e aria-describedby="ext-desc" (texto traduzido para leitores
// de ecrã); nenhum link interno (separadores, âncoras, ?lang=) tem target="_blank". Lista os que falharem.
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), SY = ler('sistemas.json'), I = ler('i18n.json');
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const DESC = {pt: 'abre num novo separador', fr: 's’ouvre dans un nouvel onglet', en: 'opens in a new tab', es: 'se abre en una nueva pestaña'};

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
const erros = [];
page.on('pageerror', e => erros.push(e.message));

const falhas = new Set(), externos = new Set(), internos = new Set();
let n = 0, nExt = 0;
const outros = [];
async function confere(l, onde) {
  const L = await page.$$eval('#app a[href]', as => as.map(a => {
    let u; try { u = new URL(a.getAttribute('href'), location.href); } catch { u = null; }
    return {href: a.getAttribute('href'), ext: !!u && /^https?:$/.test(u.protocol) && u.host !== location.host,
      target: a.getAttribute('target'), rel: (a.getAttribute('rel') || '').split(/\s+/), cls: a.classList.contains('ext'),
      desc: a.getAttribute('aria-describedby'), txt: a.textContent.trim().slice(0, 60)};
  }));
  for (const a of L) {
    n++;
    if (a.ext) {
      nExt++; externos.add(a.href);
      const ok = a.target === '_blank' && a.rel.includes('noopener') && a.rel.includes('noreferrer') && a.cls && a.desc === 'ext-desc';
      if (!ok) falhas.add(`${l} · ${onde} · externo sem separador novo: «${a.txt}» ${a.href}`);
    } else {
      internos.add(a.href);
      if (a.target === '_blank') falhas.add(`${l} · ${onde} · interno com target="_blank": «${a.txt}» ${a.href}`);
    }
  }
}

for (const l of ['pt', 'fr', 'en', 'es']) {
  const q = l === 'pt' ? '' : '?lang=' + l;
  await page.goto(BASE + q);
  await page.waitForSelector('#i-nums .inum');
  const desc = await page.$eval('#ext-desc', e => e.textContent.trim());
  if (desc !== DESC[l]) outros.push(`${l} · texto para leitores de ecrã: «${desc}» (esperado «${DESC[l]}»)`);
  await confere(l, 'Início');
  for (const c of P) {
    await page.goto(BASE + q + '#' + c.k);
    await page.waitForSelector('#ficha .doc');
    await confere(l, 'Registo · ' + c.k);
  }
  await page.goto(BASE + q + '#atores');
  await page.waitForSelector('#a-groups .agh');
  for (const c of P) {
    await page.click(`[data-cp="${c.k}"]`);
    await confere(l, 'Atores · ' + c.k);
  }
  for (const p of SY.paises) {
    await page.goto(BASE + q + '#sistemas-' + p.k);
    await page.waitForSelector('#y-box .yblk');
    for (let i = 0; i < p.niveis.length; i++) await page.click(`[data-yn="${i}"]`);
    await confere(l, 'Sistemas · ' + p.k);
  }
  await page.goto(BASE + q + '#sinais');
  await page.waitForSelector('#s-cards .card');
  await confere(l, 'Sinais');
  await page.goto(BASE + q + '#radar');
  await page.waitForSelector('#r-lista .ritem');
  await page.$$eval('#r-lista details', d => d.forEach(x => x.open = true));
  await confere(l, 'Radar');
  for (let i = 0; i < 7; i++) { await page.goto(BASE + q + '#inicio'); for (let j = 0; j < i; j++) await page.click('#car-next'); await confere(l, 'Início · carrossel ' + i); }
  await page.goto(BASE + q + '#palop');
  await page.waitForSelector('#pal-sinais .card');
  await confere(l, 'Visão regional');
  for (const c of P) for (const s of ['visao-geral', 'registo', 'indicadores', 'sistema', 'atores', 'sinais', 'radar', 'falta-saber']) {
    await page.goto(BASE + q + '#pais/' + c.k + '/' + s);
    await page.waitForSelector(`#p-corpo [data-psec="${s}"]`);
    await confere(l, `País · ${c.k} · ${s}`);
  }
  for (const [h, r] of [['#sobre', 'Sobre'], ['#privacidade', 'Privacidade']]) {
    await page.goto(BASE + q + h);
    await page.waitForSelector('#v-' + h.slice(1) + ' .sbx');
    await confere(l, r);
  }
  await page.goto(BASE + q + '#metodologia');
  await page.waitForSelector('#m-corpo section');
  await confere(l, 'Metodologia');
  await page.goto(BASE + q + '#lacunas');
  await page.waitForSelector('#l-lista .lpais');
  await confere(l, 'O que falta saber');
  await page.goto(BASE + q + '#global-local');
  await page.waitForSelector('#g-cards .gcard');
  await confere(l, 'Do global ao local');
  await page.goto(BASE + q + '#oportunidades');
  await page.waitForSelector('#op-lista > *');
  await confere(l, 'Oportunidades');
  // Mudar de língua no próprio site também mantém as marcas
  if (l === 'es') {
    await page.click('[data-lang="fr"]');
    await page.waitForFunction(() => document.documentElement.lang === 'fr');
    await confere('es→fr', 'Radar depois de mudar de língua');
  }
}
await browser.close();

const lista = [...falhas, ...outros, ...erros.map(e => 'Erro de JavaScript: ' + e)];
console.log(`Links: ${n} verificações (${nExt} externos, ${externos.size} endereços externos diferentes; ${internos.size} endereços internos), ${lista.length} falhas`);
if (lista.length) { console.log(lista.join('\n')); process.exitCode = 1; }
