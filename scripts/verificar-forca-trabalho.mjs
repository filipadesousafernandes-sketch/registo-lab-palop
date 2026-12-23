// Verifica a força de trabalho laboratorial (OMS, NHWA; corre com npm run verificar): dados de sistemas.json → forca_trabalho_lab,
// bloco em «Indicadores» dos seis países (valores, anos, gráfico, alerta, anatomia patológica) nas quatro línguas,
// sinal «palop-rh-lab-dados» coerente com os dados, Metodologia, e nenhum pedido à API no navegador.
// Sem argumento verifica dist/index.html; com um endereço verifica esse endereço. Não consulta a OMS (ver recolher-nhwa.mjs).
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), SN = ler('sinais.json'), FT = ler('sistemas.json').forca_trabalho_lab, I = ler('i18n.json').ui;
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const SER = ['tecnicos', 'cientistas'], LS = ['fr', 'en', 'es'], ID = 'palop-rh-lab-dados';
let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}
const digitos = s => +s.replace(/\D/g, '');

// Dados
igual('Seis países', Object.keys(FT.paises).sort(), P.map(c => c.k).sort());
igual('Fonte, edição e datas', [!!FT.fonte, !!FT.edicao, /^\d{4}-\d{2}-\d{2}$/.test(FT.recolhido), SER.concat('anatomia_patologica').map(s => FT.indicadores[s].codigo)], [true, true, true, ['HWF_0020', 'HWF_0019', 'NCD_CCS_path_lab']]);
for (const [k, p] of Object.entries(FT.paises)) {
  for (const s of SER) igual(`${k} · ${s}: anos crescentes e valores inteiros`, p[s].length > 0 && p[s].every((x, i) => Number.isInteger(x.valor) && x.valor >= 0 && (!i || x.ano > p[s][i - 1].ano)), true);
  igual(`${k}: anatomia patológica`, [p.anatomia_patologica.ano, ['sim', 'nao', 'sem_resposta'].includes(p.anatomia_patologica.resposta)], [2021, true]);
}

// Sinal: cada valor citado tem de ser o dos dados
const s = SN.sinais.find(x => x.id === ID);
const v = (k, se, a) => FT.paises[k][se].find(x => x.ano === a)?.valor;
const mil = (x, sep) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
igual('Sinal: classificação', [s.tipo, s.paises.length, s.forca, s.horizonte, s.dimensoes, s.fontes.length, s.fontes[0].ligacoes.map(l => l.nome)], ['Recursos humanos', 6, 'fraco', 'curto', ['rh'], 1, ['HWF_0020', 'HWF_0019']]);
for (const l of ['', ...LS]) {
  const tx = s['sinal' + (l && '_' + l)].replace(/[\u00a0\u202f]/g, ' ');
  const esperados = [v('angola', 'tecnicos', 2022), v('angola', 'tecnicos', 2024), v('guine-bissau', 'tecnicos', 2021), v('guine-bissau', 'tecnicos', 2022), v('cabo-verde', 'cientistas', 2018), v('cabo-verde', 'cientistas', 2023)].map(x => mil(x, l === 'en' ? ',' : ' '));
  igual(`Sinal (${l || 'pt'}): valores iguais aos dados`, esperados.filter(x => !new RegExp('(^|[^\\d])' + x + '([^\\d]|$)').test(tx)), []);
  igual(`Sinal (${l || 'pt'}): último ano de São Tomé e Príncipe`, tx.includes(String(FT.paises['sao-tome'].tecnicos.at(-1).ano)), true);
}
igual('Sinal: três traduções em todos os textos', ['titulo', 'tipo', 'sinal', 'leitura', 'contra', 'incerteza', 'mudaria_leitura'].flatMap(f => LS.filter(l => !s[f + '_' + l]).map(l => f + '_' + l)), []);

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
const erros = [], api = [];
page.on('pageerror', e => erros.push(e.message));
page.on('request', r => { if (/ghoapi|who\.int/.test(r.url())) api.push(r.url()); });

const RESP = {pt: ['Sim', 'Não', 'Sem resposta'], fr: ['Oui', 'Non', 'Pas de réponse'], en: ['Yes', 'No', 'No response'], es: ['Sí', 'No', 'Sin respuesta']};
let alertas = 0;
for (const l of ['pt', ...LS]) for (const [k, p] of Object.entries(FT.paises)) {
  await page.goto('about:blank');
  await page.goto(BASE + (l === 'pt' ? '' : '?lang=' + l) + '#pais/' + k + '/indicadores');
  await page.waitForSelector('#p-corpo [data-ftl]');
  const r = `${l} · ${k}`;
  const b = await page.evaluate(() => {
    const e = document.querySelector('#p-corpo [data-ftl]'), tx = x => x ? x.textContent.replace(/\s+/g, ' ').trim() : null;
    return {titulo: tx(e.querySelector('h3')), series: [...e.querySelectorAll('[data-ft]')].map(d => ({
      s: d.dataset.ft, valor: tx(d.querySelector('.v b')), ano: tx(d.querySelector('.v span')), serie: [...d.querySelectorAll('.fts span')].map(tx),
      barras: [...d.querySelectorAll('rect')].map(x => [+x.dataset.ano, +x.getAttribute('height'), +x.getAttribute('x')]), alerta: tx(d.querySelector('[data-fta]'))})),
      ap: tx(e.querySelector('[data-ftp] em')), nota: tx(e.querySelector('.ftn')), lig: e.querySelector('.ftn a').getAttribute('href'), fontes: [...e.querySelectorAll('.yfonte a')].map(a => a.getAttribute("href"))};
  });
  igual(`${r}: título`, b.titulo, I['ft.titulo'][l]);
  igual(`${r}: séries`, b.series.map(x => x.s), SER);
  const mx = Math.max(...SER.flatMap(x => p[x].map(y => y.valor)));
  for (const x of b.series) {
    const L = p[x.s], u = L.at(-1);
    igual(`${r} · ${x.s}: último valor`, digitos(x.valor), u.valor);
    igual(`${r} · ${x.s}: ano`, x.ano, I[+FT.recolhido.slice(0, 4) - u.ano > 5 ? 'ft.ultimo' : 'ft.ano'][l].replace('{a}', u.ano));
    igual(`${r} · ${x.s}: série completa`, x.serie.map(y => [+y.slice(0, 4), digitos(y.slice(5))]), L.map(y => [y.ano, y.valor]));
    igual(`${r} · ${x.s}: colunas do gráfico`, x.barras.map(y => y[0]), L.map(y => y.ano));
    igual(`${r} · ${x.s}: altura das colunas`, x.barras.every((y, i) => Math.abs(y[1] - Math.max(2, L[i].valor / mx * 76)) < .1), true);
    igual(`${r} · ${x.s}: colunas sem sobreposição`, x.barras.every((y, i) => !i || y[2] - x.barras[i - 1][2] >= 12), true);
    const saltos = [];
    for (const y of L) { const a = L.find(z => z.ano === y.ano - 1); if (a && (y.valor > 1.5 * a.valor || y.valor < .5 * a.valor)) saltos.push([a.ano, a.valor, y.ano, y.valor]); }
    igual(`${r} · ${x.s}: alerta`, x.alerta === null ? [] : [x.alerta.startsWith(I['ft.alerta'][l]), ...[...x.alerta.matchAll(/\((\d{4}): ([^→]+) → (\d{4}): ([^)]+)\)/g)].map(m => [+m[1], digitos(m[2]), +m[3], digitos(m[4])])], saltos.length ? [true, ...saltos] : []);
    if (l === 'pt' && saltos.length) alertas++;
  }
  igual(`${r}: anatomia patológica`, b.ap, RESP[l][['sim', 'nao', 'sem_resposta'].indexOf(p.anatomia_patologica.resposta)]);
  igual(`${r}: nota e ligação ao sinal`, [b.nota, b.lig], [I['ft.nota'][l] + ' ' + I['ft.lig'][l], '#s-' + ID]);
  igual(`${r}: ligações dos indicadores`, b.fontes, [...SER, 'anatomia_patologica'].map(x => FT.indicadores[x].url));
}
igual('Há pelo menos um alerta para testar', alertas > 0, true);

// Sinal nas páginas de país (regionais) e ligação a partir do bloco
for (const c of P) {
  await page.goto(BASE + '#pais/' + c.k + '/sinais');
  await page.waitForSelector(`#p-corpo [data-ps-reg]`);
  igual(`${c.k}: sinal nos regionais, com a dimensão RH`, await page.$$eval(`[data-ps-reg] [data-sid="${ID}"] [data-sdim] a`, l => l.map(a => [a.dataset.dim, a.getAttribute('href')])), [['rh', '#documentos/dim/rh']]);
}
await page.goto(BASE + '#pais/guine-bissau/indicadores');
await page.click('#p-corpo .ftn a');
await page.waitForSelector(`#s-${ID}`, {state: 'visible'});
igual('Cartão do sinal: uma fonte, com as duas ligações', await page.$eval(`#s-${ID}`, e => [+e.querySelector('[data-nf]').dataset.nf, [...e.querySelectorAll('.fontes a')].map(a => a.textContent)]), [1, ['HWF_0020', 'HWF_0019']]);

// Metodologia
await page.goto(BASE + '#metodologia');
await page.waitForSelector('#met-sistemas [data-ftm]');
igual('Metodologia: indicadores e regra do alerta', await page.$eval('#met-sistemas [data-ftm]', e => [[...e.querySelectorAll('a')].map(a => a.textContent), /50%/.test(e.parentElement.textContent)]), [['HWF_0020', 'HWF_0019', 'NCD_CCS_path_lab'], true]);

// Telemóvel
await page.setViewportSize({width: 390, height: 844});
for (const k of ['guine-bissau', 'mocambique']) {
  await page.goto(BASE + '#pais/' + k + '/indicadores');
  await page.waitForSelector('#p-corpo [data-ftl]');
  igual(`${k}: sem deslocamento horizontal no telemóvel`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}
igual('Sem pedidos à OMS no navegador', api, []);
igual('Erros de JavaScript na página', erros, []);
await browser.close();
console.log(`Força de trabalho: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
