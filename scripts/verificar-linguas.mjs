// Verifica as quatro línguas do site (PT, FR, EN, ES) (corre com npm run verificar).
// O site abre em português; cada botão do seletor muda os textos principais, o endereço (?lang=) e <html lang>,
// sem recarregar a página; ?lang=fr abre em francês; nenhum texto da interface fica por traduzir
// (os que forem encontrados são listados); os campos de conteúdo de data/ têm tradução nas três línguas.
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const I = ler('i18n.json');
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const LS = ['fr', 'en', 'es'], HTMLLANG = {pt: 'pt-PT', fr: 'fr', en: 'en', es: 'es'};

let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}

// 1. Textos da interface (data/i18n.json): as quatro línguas preenchidas em todas as chaves
for (const sec of ['html', 'aria', 'ui'])
  igual(`i18n.json: chaves de «${sec}» com as quatro línguas`, Object.entries(I[sec]).filter(([, v]) => ['pt', ...LS].some(l => !v[l])).map(([k]) => k), []);

// 1b. Textos fixos do template: todos marcados com data-i18n (exceto os códigos do seletor)
{
  const t = readFileSync('src/template.html', 'utf8');
  let a = t.slice(t.indexOf('<div id="app">'), t.indexOf('</div><!-- /app -->'));
  for (let i = 0; i < 5; i++) a = a.replace(/<(\w+)([^>]*data-i18n=[^>]*)>[\s\S]*?<\/\1>/g, '');
  const sem = [];
  a.replace(/>([^<>]+)</g, (m, s) => { s = s.trim(); if (/[A-Za-zÀ-ú]{2,}/.test(s) && !['PT', 'FR', 'EN', 'ES'].includes(s)) sem.push(s); });
  igual('Textos fixos do template sem data-i18n', sem, []);
  igual('Chaves data-i18n do template existem em i18n.json', [...t.matchAll(/data-i18n="(\w+)"/g)].map(m => m[1]).filter(k => !I.html[k]), []);
}

// 2. Conteúdo: cada campo de texto traduzível tem _fr, _en e _es
const tem = v => typeof v === 'string' && /[A-Za-zÀ-ú]{2,}/.test(v);
const faltam = [];
function campos(o, fs, onde) {
  for (const f of fs) {
    const v = o[f];
    if (!(tem(v) || (Array.isArray(v) && v.some(tem)) || (v && typeof v === 'object' && !Array.isArray(v)))) continue;
    for (const l of LS) if (o[f + '_' + l] == null) faltam.push(`${onde} · ${f}_${l}`);
  }
}
const P = ler('paises.json'), SN = ler('sinais.json'), AT = ler('atores.json'), SY = ler('sistemas.json'), SR = ler('radar.json'), SITE = ler('site.json'), GL = ler('global-local.json');
for (const c of P) {
  campos(c, ['n', 'st', 'nota'], c.k);
  [...c.docs, ...c.acts].forEach(d => campos(d, ['t', 'tp', 'per', 'es', 'am', 'lab', 'ligacao_area', 'ligacao_lab'], `${c.k} · ${d.t}`));
}
campos(SN, ['escala_forca', 'escala_horizonte'], 'sinais.json');
for (const s of SN.sinais) {
  campos(s, ['titulo', 'tipo', 'sinal', 'leitura', 'contra', 'justificacao'], s.id);
  (s.indicios || []).forEach((x, i) => campos(x, ['texto'], `${s.id} · indício ${i + 1}`));
}
campos(AT, ['nota'], 'atores.json');
AT.atores.forEach(a => campos(a, ['nome', 'tipo', 'origem'], a.id));
AT.ligacoes.forEach((l, i) => campos(l, ['papel', 'periodo', 'objeto'], `ligação ${i + 1} (${l.ator})`));
campos(SY, ['nota'], 'sistemas.json');
Object.entries(SY.fontes_indicadores).forEach(([k, f]) => campos(f, ['nome'], 'fonte ' + k));
for (const p of SY.paises) {
  p.niveis.forEach(nv => { campos(nv, ['nivel', 'descricao', 'estruturas'], `${p.k} · ${nv.nivel}`); nv.laboratorio.forEach(x => campos(x, ['t'], `${p.k} · ${nv.nivel}`)); });
  p.dalys_2023.forEach(d => campos(d, ['causa'], p.k));
}
SR.itens.forEach(x => campos(x, ['titulo', 'resumo'], 'radar · ' + x.titulo));
campos(SITE, ['destaques'], 'site.json');
campos(SITE.novidades, ['mes', 'itens'], 'site.json · novidades');
campos(GL, ['nota'], 'global-local.json');
for (const e of GL.entradas) { campos(e, ['titulo', 'quem_quando', 'decidido', 'ligacao_lab'], e.id); Object.entries(e.paises).forEach(([k, x]) => campos(x, ['texto'], `${e.id} · ${k}`)); }
igual('Campos de conteúdo sem tradução', faltam, []);

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
const erros = [];
page.on('pageerror', e => erros.push(e.message));

const H = (k, l) => I.html[k][l];
const principais = () => page.evaluate(() => ({
  lang: document.documentElement.lang,
  tabs: [...document.querySelectorAll('#menu .mi, #dd-temas a')].map(a => a.textContent.trim()),
  h1: document.querySelector('h1').textContent.trim(),
  kicker: document.querySelector('header .subt').textContent.trim(),
  nota: document.getElementById('lang-nota').hidden ? null : document.getElementById('lang-nota').textContent.trim(),
  premido: [...document.querySelectorAll('.langbox [data-lang]')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.lang),
  lang_url: new URLSearchParams(location.search).get('lang'),
}));
const esperado = l => ({
  lang: HTMLLANG[l], tabs: ['h003', 'h174', 'h175', 'h004', 'h006', 'h005', 'h007', 'h147', 'h097', 'h204', 'h176'].map(k => H(k, l)), h1: H('h002', l), kicker: H('h001', l),
  nota: l === 'pt' ? null : H('h142', l), premido: [l], lang_url: l === 'pt' ? null : l,
});

// 3. Abre em português, sem ?lang
await page.goto(BASE);
await page.waitForSelector('#i-nums .inum');
igual('Abre em português', await principais(), esperado('pt'));
igual('Seletor: quatro botões com aria-label e aria-pressed', await page.$$eval('.langbox [data-lang]', l => l.map(b => [b.textContent, b.getAttribute('aria-label'), b.hasAttribute('aria-pressed')])),
  [['PT', 'Português', true], ['FR', 'Français', true], ['EN', 'English', true], ['ES', 'Español', true]]);
igual('Seletor: grupo com aria-label', await page.$eval('.langs', e => [e.getAttribute('role'), e.getAttribute('aria-label')]), ['group', 'Língua']);

// 4. Cada botão muda os textos principais e o endereço, sem recarregar
await page.evaluate(() => { window.__semRecarregar = true; });
for (const l of [...LS, 'pt']) {
  await page.click(`.langbox [data-lang="${l}"]`);
  await page.waitForFunction(x => document.documentElement.lang === x, HTMLLANG[l]);
  igual(`Botão ${l.toUpperCase()}: textos principais, endereço e aria-pressed`, await principais(), esperado(l));
  igual(`Botão ${l.toUpperCase()}: a página não recarrega`, await page.evaluate(() => window.__semRecarregar === true), true);
}
// Muda de língua dentro de um separador e mantém-se no separador
await page.goto(BASE + '#atores');
await page.waitForSelector('#a-groups .agh');
await page.click('.langbox [data-lang="en"]');
await page.waitForFunction(() => document.documentElement.lang === 'en');
igual('Mudar de língua mantém o separador e a âncora', await page.evaluate(() => [document.body.dataset.view, location.hash, new URLSearchParams(location.search).get('lang')]), ['atores', '#tema/atores', 'en']);

// 5. ?lang=fr abre em francês (também com âncora)
await page.goto(BASE + '?lang=fr');
await page.waitForSelector('#i-nums .inum');
igual('?lang=fr abre em francês', await principais(), esperado('fr'));
await page.goto(BASE + '?lang=es#registo');
await page.waitForSelector('#ficha .doc');
igual('?lang=es#registo abre o Registo em espanhol', await page.evaluate(() => [document.documentElement.lang, document.body.dataset.view, document.getElementById('tab-registo').getAttribute('aria-current')]), ['es', 'registo', 'page']);
await page.goto(BASE + '?lang=xx');
await page.waitForSelector('#i-nums .inum');
igual('?lang desconhecido abre em português', (await principais()).lang, 'pt-PT');

// 6. Datas por extenso em cada língua
const LONGA = {pt: '22 de dezembro de 2026', fr: '22 décembre 2026', en: '22 December 2026', es: '22 de diciembre de 2026'};
for (const l of ['pt', ...LS]) {
  await page.goto(BASE + (l === 'pt' ? '' : '?lang=' + l) + '#registo');
  await page.waitForSelector('#ficha .doc');
  igual(`Data de revisão por extenso (${l})`, await page.$eval('#r-rev', e => e.textContent), I.ui.rev[l].replace('{d}', LONGA[l]));
}

// 7. Textos da interface por traduzir: percorre os separadores em cada língua e procura textos portugueses
//    da interface (data/i18n.json) e do conteúdo (campos com tradução diferente do original).
//    Ficam de fora, por regra, os títulos de documentos e os nomes de instituições (mostrados no original,
//    com a tradução por baixo) e os nomes das fontes (citações).
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ptUI = [];
for (const sec of ['html', 'aria', 'ui']) for (const [k, v] of Object.entries(I[sec])) ptUI.push({k: sec + '.' + k, v});
const ptConteudo = new Map();
const junta = (o, fs) => { for (const f of fs) if (tem(o[f])) ptConteudo.set(o[f], o); };
for (const c of P) { junta(c, ['st', 'nota']); [...c.docs, ...c.acts].forEach(d => junta(d, ['tp', 'es', 'am', 'lab', 'ligacao_lab'])); }
for (const s of SN.sinais) { junta(s, ['titulo', 'sinal', 'leitura', 'contra', 'justificacao']); (s.indicios || []).forEach(x => junta(x, ['texto'])); }
AT.ligacoes.forEach(l => junta(l, ['papel', 'objeto']));
for (const p of SY.paises) p.niveis.forEach(nv => { junta(nv, ['descricao']); nv.laboratorio.forEach(x => junta(x, ['t'])); });
SR.itens.forEach(x => junta(x, ['titulo', 'resumo']));
for (const e of GL.entradas) { junta(e, ['titulo', 'quem_quando', 'decidido', 'ligacao_lab']); Object.values(e.paises).forEach(x => junta(x, ['texto'])); }

async function textosVisiveis() {
  return page.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode, el = t.parentElement, s = t.textContent.replace(/\s+/g, ' ').trim();
      if (!s || !el || el.closest('script,style,small.trad,[hidden]')) continue;
      if (el.closest('a[href^="http"], .src, .isrc, .fontes, .lr-f, .yfonte, .rsrc, .doc h4, .ditem h4, .pbox p > b, .aa b, .lr-h b, .asum b')) continue;
      out.push(s);
    }
    for (const e of document.querySelectorAll('#app [aria-label], #app [title]'))
      for (const a of ['aria-label', 'title']) if (e.hasAttribute(a) && !e.closest('[hidden]') && !e.hasAttribute('data-lang')) out.push(e.getAttribute(a).trim());
    return out;
  });
}
const porTraduzir = new Map();
function procura(l, onde, textos) {
  for (const s of new Set(textos)) {
    for (const {k, v} of ptUI) {
      if (v.pt === v[l] || v.pt.length < 4 || k === 'ui.h.intervalo') continue;
      const fixo = v.pt.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      const re = /\{\w+\}/.test(fixo) ? new RegExp('^' + fixo.split(/\{\w+\}/).map(esc).join('.{1,30}?') + '$') : null;
      if (re ? re.test(s) : s === fixo) porTraduzir.set(`${l} · ${onde} · ${k}: «${s.slice(0, 90)}»`, 1);
    }
    const o = ptConteudo.get(s);
    if (o && Object.entries(o).some(([f, v]) => v === s && o[f + '_' + l] && o[f + '_' + l] !== s)) porTraduzir.set(`${l} · ${onde} · conteúdo: «${s.slice(0, 90)}»`, 1);
  }
}
for (const l of LS) {
  const q = '?lang=' + l;
  await page.goto(BASE + q);
  await page.waitForSelector('#i-nums .inum');
  procura(l, 'Início', await textosVisiveis());
  for (let i = 0; i < 7; i++) { await page.click('#car-next'); procura(l, 'Início · carrossel', await textosVisiveis()); }
  for (const c of P) {
    await page.goto(BASE + q + '#' + c.k);
    await page.waitForSelector('#ficha .doc');
    procura(l, 'Registo · ' + c.k, await textosVisiveis());
  }
  await page.click('[data-ly="dec"], #ly-dec');
  procura(l, 'Registo · camada do inquérito', await textosVisiveis());
  await page.goto(BASE + q + '#atores');
  await page.waitForSelector('#a-groups .agh');
  for (const g of await page.$$eval('#a-groups .agh', l => l.map(b => b.dataset.tg))) await page.click(`#a-groups [data-tg="${g}"]`);
  procura(l, 'Atores', await textosVisiveis());
  await page.click('#a-groups [data-ai]');
  procura(l, 'Atores · ator', await textosVisiveis());
  for (const p of SY.paises) {
    await page.goto(BASE + q + '#sistemas-' + p.k);
    await page.waitForSelector('#y-box .yblk');
    for (let i = 0; i < p.niveis.length; i++) {
      await page.click(`[data-yn="${i}"]`);
      procura(l, 'Sistemas · ' + p.k, await textosVisiveis());
    }
  }
  await page.goto(BASE + q + '#sinais');
  await page.waitForSelector('#s-cards .card');
  procura(l, 'Sinais', await textosVisiveis());
  await page.goto(BASE + q + '#radar');
  await page.waitForSelector('#r-lista .ritem');
  await page.$$eval('#r-lista details', d => d.forEach(x => x.open = true));
  procura(l, 'Radar', await textosVisiveis());
  await page.click('[data-rf="p"][data-v="sao-tome"]');
  procura(l, 'Radar · país sem itens', await textosVisiveis());
  await page.goto(BASE + q + '#documentos/texto/nao');
  await page.waitForSelector('#d-lista .ditem');
  procura(l, 'Registo · documentos e matriz', await textosVisiveis());
  await page.goto(BASE + q + '#lacunas');
  await page.waitForSelector('#l-lista .lpais');
  procura(l, 'O que falta saber', await textosVisiveis());
  await page.goto(BASE + q + '#global-local');
  await page.waitForSelector('#g-cards .gcard');
  procura(l, 'Do global ao local', await textosVisiveis());
  await page.goto(BASE + q + '#oportunidades');
  await page.waitForSelector('#op-lista > *');
  procura(l, 'Oportunidades', await textosVisiveis());
  await page.goto(BASE + q + '#palop');
  await page.waitForSelector('#pal-sinais .card');
  procura(l, 'Visão regional', await textosVisiveis());
  for (const c of P) for (const s of ['visao-geral', 'registo', 'indicadores', 'sistema', 'atores', 'sinais', 'radar', 'falta-saber']) {
    await page.goto(BASE + q + '#pais/' + c.k + '/' + s);
    await page.waitForSelector(`#p-corpo [data-psec="${s}"]`);
    procura(l, `País · ${c.k} · ${s}`, await textosVisiveis());
  }
  for (const [h, r] of [['#sobre', 'Sobre'], ['#privacidade', 'Privacidade']]) {
    await page.goto(BASE + q + h);
    await page.waitForSelector('#v-' + h.slice(1) + ' .sbx');
    procura(l, r, await textosVisiveis());
  }
  await page.goto(BASE + q + '#metodologia');
  await page.waitForSelector('#m-corpo section');
  procura(l, 'Metodologia', await textosVisiveis());
}
// O texto português fixo no template é igual ao de data/i18n.json
{
  const T = readFileSync('src/template.html', 'utf8'), lim = s => s.replace(/\s+/g, ' ').trim(), dif2 = [];
  for (const k in I.html) for (const m of T.matchAll(new RegExp('<([a-z0-9]+)[^>]*data-i18n="' + k + '"[^>]*>([\\s\\S]*?)</\\1>', 'g'))) {
    const tags = m[2].match(/<(a|span)\b[^>]*>[\s\S]*?<\/\1>/g) || [];
    if (lim(m[2]) !== lim(I.html[k].pt.replace(/\{(\d)\}/g, (x, i) => tags[+i] || ''))) dif2.push(k);
  }
  igual('Textos portugueses do template iguais aos de data/i18n.json', dif2, []);
}
igual('Textos da interface por traduzir', [...porTraduzir.keys()], []);
igual('Erros de JavaScript', erros, []);

await browser.close();
console.log(`Línguas: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
