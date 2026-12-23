// Verifica o redesenho (por país + por tema) contra data/ (corre com npm run verificar):
// todas as rotas nas quatro línguas, incluindo os endereços antigos; cada secção de país mostra só essa secção e tem
// o conteúdo esperado; o carrossel pausa, retoma e respeita prefers-reduced-motion; em 1440 px e 390 px os
// mini-cartões (ou pontos) não se sobrepõem ao mapa, à silhueta nem ao texto do topo.
// Com --capturas guarda capturas de ecrã em propostas/redesenho-capturas/ (fora do repositório público).
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site publicado) verifica esse endereço.
import {readFileSync, mkdirSync, statSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), SN = ler('sinais.json'), SY = ler('sistemas.json'), GL = ler('global-local.json'), AT = ler('atores.json'), RD = ler('radar.json');
const args = process.argv.slice(2), CAP = args.includes('--capturas');
const BASE = args.find(a => !a.startsWith('--')) || pathToFileURL(resolve('dist/index.html')).href;
const LS = ['pt', 'fr', 'en', 'es'];
const SECS = ['visao-geral', 'registo', 'indicadores', 'sistema', 'atores', 'sinais', 'radar', 'falta-saber'];
const DIMS = ['gov', 'rede', 'qual', 'rh', 'equip', 'transp', 'sil', 'fin', 'reg'];

let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}

// Dados auxiliares (mesmas regras do site)
const D = k => { const c = P.find(x => x.k === k); return [...c.docs, ...c.acts]; };
const vigorPleno = d => d.estado_nivel === 'vigor_publico' && !d.adocao_por_confirmar;
const celula = (k, dm) => { const L = D(k).filter(d => d.dimensoes.includes(dm)); return L.some(vigorPleno) ? 'cheio' : L.some(d => ['vigor_publico', 'vigor_sem_texto', 'previsto'].includes(d.estado_nivel)) ? 'vazio' : 'nada'; };
const lacunas = k => D(k).filter(d => ['sem_info', 'previsto'].includes(d.estado_nivel)).length + DIMS.filter(dm => celula(k, dm) === 'nada').length
  + GL.entradas.filter(e => !e.paises[k]?.texto).length + SN.sinais.filter(s => s.incerteza && s.paises.includes(k)).length;

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const erros = [];
let page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
page.on('pageerror', e => erros.push(e.message));
const estado = () => page.evaluate(() => ({view: document.body.dataset.view, hash: location.hash, vis: !document.getElementById('v-' + document.body.dataset.view).hidden}));

// 1. Rotas nas quatro línguas, incluindo os endereços antigos
const ROTAS = [['', 'inicio', ''], ['#inicio', 'inicio', '#inicio'], ['#palop', 'palop', '#palop'], ['#pais/angola', 'pais', '#pais/angola/visao-geral'],
  ['#tema/registo', 'registo', '#tema/registo'], ['#tema/sistemas', 'sistemas', '#tema/sistemas'], ['#tema/atores', 'atores', '#tema/atores'], ['#tema/sinais', 'sinais', '#tema/sinais'],
  ['#global-local', 'sinais', '#global-local'], ['#radar', 'sinais', '#radar'], ['#metodologia', 'metodologia', '#metodologia'], ['#lacunas', 'lacunas', '#lacunas'],
  ['#sobre', 'sobre', '#sobre'], ['#privacidade', 'privacidade', '#privacidade'], ['#declaracao-interesses', 'sobre', '#declaracao-interesses'], ['#como-citar', 'sobre', '#como-citar'],
  ['#registo', 'registo', '#tema/registo'], ['#atores', 'atores', '#tema/atores'], ['#sistemas', 'sistemas', '#tema/sistemas'], ['#sinais', 'sinais', '#tema/sinais'],
  ['#guine-bissau', 'registo', '#guine-bissau'], ['#s-' + SN.sinais[0].id, 'sinais', '#s-' + SN.sinais[0].id], ['#a-' + AT.atores[0].id, 'atores', '#a-' + AT.atores[0].id],
  ['#sistemas-mocambique', 'sistemas', '#sistemas-mocambique'], ['#sinais-metodologia', 'sinais', '#sinais-metodologia'], ['#documentos/texto/nao', 'registo', '#documentos/texto/nao'],
  ['#tema/atores/angola', 'atores', '#tema/atores/angola'],
  ...P.flatMap(c => SECS.map(s => ['#pais/' + c.k + '/' + s, 'pais', '#pais/' + c.k + '/' + s]))];
for (const l of LS) {
  for (const [h, v, hh] of ROTAS) {
    await page.goto(BASE + (l === 'pt' ? '' : '?lang=' + l) + h);
    await page.waitForTimeout(40);
    igual(`[${l}] rota ${h || '(sem âncora)'}`, await estado(), {view: v, hash: hh, vis: true});
  }
}
await page.goto(BASE + '#tema/atores/angola');
igual('#tema/atores/<país> seleciona o país na infografia', await page.$eval('[data-cp][aria-pressed=true]', e => e.dataset.cp), 'angola');

// 2. Cada secção de país mostra só essa secção, com o conteúdo esperado dos dados
for (const c of P) {
  const k = c.k, SS = SN.sinais.filter(s => s.paises.includes(k));
  for (const s of SECS) {
    await page.goto(BASE + '#pais/' + k + '/' + s);
    await page.waitForSelector(`#p-corpo [data-psec="${s}"]`);
    const v = await page.evaluate(() => ({secs: [...document.querySelectorAll('#p-corpo .psec')].map(x => x.dataset.psec), atual: document.querySelector('#p-secs [aria-current=page]').dataset.ps}));
    igual(`${k}/${s}: só esta secção e botão marcado`, v, {secs: [s], atual: s});
  }
  await page.goto(BASE + '#pais/' + k + '/visao-geral');
  igual(`${k}: topo (nome, silhueta e contagens)`, await page.evaluate(() => [document.getElementById('p-nome').textContent, !!document.querySelector('#p-sil svg.sil path'), [...document.querySelectorAll('#p-count b')].map(b => +b.textContent)]),
    [c.n, true, [c.docs.length, c.acts.length, SS.length, RD.itens.filter(x => x.pais === k).length]]);
  igual(`${k}: contexto (Banco Mundial e Fundo Global)`, await page.$eval('#p-ctx .pctx', e => e.dataset.ctx), k);
  igual(`${k}: visão geral — dimensões`, await page.$$eval('[data-pdm]', l => l.map(x => [x.dataset.pdm, x.dataset.cel])), DIMS.map(dm => [dm, celula(k, dm)]));
  igual(`${k}: visão geral — sinais do país`, await page.$$eval('[data-pv="sinais"] li', l => l.length), SS.length);
  igual(`${k}: visão geral — «Do global ao local»`, await page.$$eval('[data-pv="global"] li', l => l.length), GL.entradas.filter(e => e.paises[k]?.texto).length);
  await page.goto(BASE + '#pais/' + k + '/registo');
  igual(`${k}: registo — todos os documentos`, await page.$$eval('#p-corpo [data-pd]', l => l.length), D(k).length);
  await page.click('[data-pdim="rede"]');
  igual(`${k}: registo — filtro por dimensão`, await page.$$eval('#p-corpo [data-pd]', l => l.length), D(k).filter(d => d.dimensoes.includes('rede')).length);
  await page.goto(BASE + '#pais/' + k + '/indicadores');
  igual(`${k}: indicadores`, await page.$$eval('[data-pi] em', l => l.map(e => e.textContent)), ['unidade', 'politica', 'lnde', 'orcamento', 'transporte', 'sgq', 'csp', 'mon', 'rep'].map(i => c.d == null ? 'Sem resposta' : c.d[i] ? 'Sim' : 'Não consta da lista publicada'));
  await page.goto(BASE + '#pais/' + k + '/sistema');
  const p = SY.paises.find(x => x.k === k);
  igual(`${k}: sistema de saúde — níveis`, await page.$$eval('#p-corpo [data-pyn]', l => l.map(b => b.textContent)), p.niveis.map(x => x.nivel));
  await page.click(`#p-corpo [data-pyn="${p.niveis.length - 1}"]`);
  igual(`${k}: sistema de saúde — detalhe do nível`, await page.$eval('#p-corpo [data-pdet] h3', e => e.textContent), p.niveis.at(-1).nivel);
  await page.goto(BASE + '#pais/' + k + '/atores');
  igual(`${k}: atores — ligações do país`, await page.$$eval('#p-corpo [data-pl]', l => l.length), AT.ligacoes.filter(l => l.pais === k).length);
  await page.goto(BASE + '#pais/' + k + '/sinais');
  igual(`${k}: sinais — do país e regionais`, await page.evaluate(() => [document.querySelectorAll('[data-ps-own] .card').length, document.querySelectorAll('[data-ps-reg] .card').length]), [SS.filter(s => s.paises.length === 1).length, SS.filter(s => s.paises.length > 1).length]);
  igual(`${k}: sinais — sem âncoras repetidas`, await page.$$eval('#p-corpo .card[id]', l => l.length), 0);
  await page.goto(BASE + '#pais/' + k + '/radar');
  igual(`${k}: radar`, await page.$$eval('#p-corpo .ritem', l => l.length), RD.itens.filter(x => x.pais === k).length);
  await page.goto(BASE + '#pais/' + k + '/falta-saber');
  igual(`${k}: o que falta saber`, await page.$$eval('#p-corpo [data-lt]', l => l.length), lacunas(k));
}

// 3. Visão regional
await page.goto(BASE + '#palop');
await page.waitForSelector('#pal-sinais .card');
igual('Visão regional: sinais transversais', await page.$$eval('#pal-sinais .card', l => l.map(c => c.dataset.sid)), SN.sinais.filter(s => s.paises.length > 1 || /regional/i.test(s.tipo || '')).map(s => s.id));
const multi = Object.entries(AT.ligacoes.reduce((o, l) => ((o[l.ator] = o[l.ator] || new Set()).add(l.pais), o), {})).filter(([, s]) => s.size >= 2).length;
igual('Visão regional: atores em dois ou mais países', await page.$$eval('#pal-atores .pa', l => l.length), multi);
igual('Visão regional: indicadores lado a lado (9 × 6)', await page.evaluate(() => [document.querySelectorAll('#pal-ind tbody tr').length, document.querySelectorAll('#pal-ind thead th').length]), [9, 7]);
igual('Visão regional: lista de países como alternativa ao mapa', await page.$$eval('#pal-lista a', l => l.map(a => a.getAttribute('href'))), P.map(c => '#pais/' + c.k + '/visao-geral'));
igual('Visão regional: marcadores iguais nos seis países', await page.$$eval('#pal-map .mk', l => l.map(m => [m.querySelectorAll('circle').length, m.querySelectorAll('line').length, !!m.querySelector('text').textContent])), P.map(() => [1, 1, true]));
igual('Visão regional: sem anéis', await page.$$eval('#pal-map .ring, #i-map .ring', l => l.length), 0);

// 4. Metodologia e menu
await page.goto(BASE + '#metodologia');
igual('Metodologia: notas dos cinco temas, áreas, oportunidades e contacto', await page.$$eval('#m-corpo > section', l => l.map(s => s.dataset.mt)), ['registo', 'atores', 'sistemas', 'sinais', 'radar', 'areas', 'oportunidades', 'contacto']);
await page.goto(BASE);
await page.click('#tab-paises');
igual('Menu «Países»: PALOP e os seis', await page.$$eval('#dd-paises a', l => l.map(a => a.getAttribute('href'))), ['#palop', ...P.map(c => '#pais/' + c.k + '/visao-geral')]);
await page.keyboard.press('Escape');
igual('Menu fecha com Escape', await page.$eval('#dd-paises', e => e.hidden), true);
await page.close();

// 5. Carrossel: avança, pausa (botão, rato, foco), retoma, e não avança com prefers-reduced-motion
page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'no-preference'});
page.on('pageerror', e => erros.push(e.message));
const contador = () => page.$eval('#car-n', e => e.textContent);
await page.goto(BASE);
await page.mouse.move(5, 5);
igual('Carrossel: começa no cartão PALOP', [await contador(), await page.$eval('#car-stage .car-slide:not([hidden])', e => e.dataset.slide)], ['01 / 07', 'palop']);
await page.waitForTimeout(6400);
igual('Carrossel: avança ao fim de 6 s', await contador(), '02 / 07');
await page.click('#car-pause');
await page.mouse.move(5, 5);
igual('Carrossel: botão passa a «Continuar»', await page.$eval('#car-pause', e => [e.textContent, e.getAttribute('aria-pressed')]), ['Continuar', 'true']);
await page.waitForTimeout(6400);
igual('Carrossel: em pausa não avança', await contador(), '02 / 07');
await page.click('#car-pause');
await page.mouse.move(5, 5);
await page.evaluate(() => document.activeElement.blur());
await page.waitForTimeout(6400);
igual('Carrossel: retoma depois de «Continuar»', await contador(), '03 / 07');
await page.hover('#car-stage');
await page.waitForTimeout(6400);
igual('Carrossel: pausa com o rato por cima', await contador(), '03 / 07');
await page.mouse.move(5, 5);
await page.focus('#car-next');
await page.waitForTimeout(6400);
igual('Carrossel: pausa com o foco do teclado', await contador(), '03 / 07');
igual('Carrossel: barra de progresso a mostarda', await page.$eval('#car-prog', e => getComputedStyle(e).backgroundColor), 'rgb(242, 194, 48)');
await page.close();
page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
await page.goto(BASE);
await page.mouse.move(5, 5);
await page.waitForTimeout(7000);
igual('Carrossel: com prefers-reduced-motion não avança sozinho', [await contador(), await page.$eval('#car-pause', e => e.textContent)], ['01 / 07', 'Continuar']);
await page.close();

// 6. Sobreposição: mini-cartões (ou pontos) fora do mapa, da silhueta e do texto do topo, em 1440 px e 390 px
const caixas = () => page.evaluate(() => {
  const r = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
  const s = document.querySelector('#car-stage .car-slide:not([hidden])');
  const viz = s.querySelector('.car-viz svg, .car-viz .imapbox'), txt = s.querySelector('.car-txt');
  const mini = [...document.querySelectorAll('#car-mini button, #car-dots button')].filter(b => b.offsetParent).map(r);
  return {slide: s.dataset.slide, viz: r(viz), txt: r(txt), mini};
});
const cruza = (a, b) => !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);
for (const [nome, vp] of [['1440 px', {width: 1440, height: 900}], ['390 px', {width: 390, height: 844, isMobile: true, hasTouch: true}]]) {
  const {width, height, ...extra} = vp;
  page = await browser.newPage({viewport: {width, height}, reducedMotion: 'reduce', ...extra});
  await page.goto(BASE);
  await page.waitForTimeout(300);
  for (let i = 0; i < 7; i++) {
    const c = await caixas();
    igual(`[${nome}] cartão ${c.slide}: mini-cartões visíveis`, c.mini.length > 0, true);
    igual(`[${nome}] cartão ${c.slide}: mini-cartões não tapam o mapa ou a silhueta nem o texto`, c.mini.filter(m => cruza(m, c.viz) || cruza(m, c.txt)).length, 0);
    await page.click('#car-next');
  }
  if (CAP) {
    mkdirSync('propostas/redesenho-capturas', {recursive: true});
    const tag = nome === '1440 px' ? 'desktop' : 'telemovel';
    await page.goto(BASE + '#inicio'); await page.waitForTimeout(500);
    await page.screenshot({path: `propostas/redesenho-capturas/${tag}-inicio-palop.png`, fullPage: tag === 'telemovel'});
    await page.click('#car-next'); await page.click('#car-next'); await page.click('#car-next'); await page.waitForTimeout(300);
    await page.screenshot({path: `propostas/redesenho-capturas/${tag}-inicio-guine-bissau.png`});
    for (const [h, f] of [['#palop', 'palop'], ['#pais/guine-bissau/visao-geral', 'pais-guine-bissau-visao-geral'], ['#pais/guine-bissau/sinais', 'pais-guine-bissau-sinais'], ['#tema/sinais', 'tema-sinais']]) {
      await page.goto(BASE + h); await page.waitForTimeout(600);
      await page.screenshot({path: `propostas/redesenho-capturas/${tag}-${f}.png`, fullPage: true});
    }
  }
  await page.close();
}
igual('Erros de JavaScript', erros, []);
await browser.close();
if (!args.find(a => !a.startsWith('--'))) console.log(`Tamanho de dist/index.html: ${(statSync('dist/index.html').size / 1024).toFixed(0)} KB`);
console.log(`Redesenho: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
