// Verifica o separador «Oportunidades» (corre com npm run verificar):
// ordenação pelo prazo (contínuos no fim), expiração no navegador com datas simuladas e no build, prazo a coral a 14 dias ou menos,
// filtros, cartão de entrada no Início (posição e texto calculado), mensagem de lista vazia com a próxima revisão,
// item do menu, secção da Metodologia, e ausência de oportunidades nas páginas dos países e na visão regional.
// Usa dist/index.html com dados de teste (o ficheiro data/oportunidades.json não é alterado).
import {readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync} from 'fs';
import {resolve, join} from 'path';
import {tmpdir} from 'os';
import {execFileSync} from 'child_process';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const I18 = JSON.parse(readFileSync('data/i18n.json', 'utf8')).ui;
const P = JSON.parse(readFileSync('data/paises.json', 'utf8'));
let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    esperado: ${b}`);
}
const base = {financiador: 'Financiador de teste', candidatos: ['ong'], paises: [], elegibilidade: 'geral', montante: '10 000 EUR', duracao: '12 meses', lingua: 'Inglês', resumo: 'Resumo de teste.', dimensoes: ['qual'], url: 'https://example.org/aviso', verificado: '2026-12-13'};
const FIX = {revisto: '2026-12-13', abertas: [
  {...base, id: 'b', titulo: 'Concurso B', tipo: 'investigacao', prazo: '2027-02-01', candidatos: ['investigadores'], elegibilidade: 'nominal', paises: ['mocambique'], candidatura_europeia: true},
  {...base, id: 'c', titulo: 'Concurso C', tipo: 'formacao', prazo: 'continuo', candidatos: ['individual']},
  {...base, id: 'a', titulo: 'Concurso A', tipo: 'subvencao', prazo: '2026-12-20', elegibilidade: 'nominal', paises: ['guine-bissau', 'cabo-verde'], ligacao_autora: true},
  {...base, id: 'd', titulo: 'Concurso D', tipo: 'premio', prazo: '2026-12-10'},
  {...base, id: 'e', titulo: 'Concurso E', tipo: 'equipamento', prazo: '2026-12-13', candidatos: ['publicas']}
], arquivo: [{...base, id: 'f', titulo: 'Concurso F', tipo: 'subvencao', prazo: '2026-11-30'}]};

const DIST = resolve('dist/index.html');
const html = readFileSync(DIST, 'utf8');
const re = /const OP=\{.*?\};\n/;
igual('dist/index.html tem os dados das oportunidades', re.test(html), true);
const tmp = mkdtempSync(join(tmpdir(), 'oport-'));
const FIXF = join(tmp, 'index.html');
writeFileSync(FIXF, html.replace(re, () => 'const OP=' + JSON.stringify(FIX) + ';\n'));
const VAZ = join(tmp, 'vazio.html');
writeFileSync(VAZ, html.replace(re, () => 'const OP=' + JSON.stringify({revisto: '2026-12-13', abertas: [], arquivo: []}) + ';\n'));
const URLD = pathToFileURL(DIST).href, URLF = pathToFileURL(FIXF).href, URLV = pathToFileURL(VAZ).href;

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
async function abre(url, hoje, w = 1280) {
  const ctx = await browser.newContext({viewport: {width: w, height: 900}, bypassCSP: true}) /* os dados de teste mudam o hash do script; a CSP é verificada em verificar-paginas.mjs */;
  await ctx.addInitScript(h => { window.__HOJE = h; }, hoje);
  const page = await ctx.newPage();
  await page.goto(url);
  return page;
}
const ordem = page => page.$$eval('#op-lista .op-card', l => l.map(c => c.dataset.op));
const arq = page => page.$$eval('#op-arq-l li', l => l.map(c => c.dataset.oparq));

// Ordenação, prazo e expiração (hoje = 13.12.2026)
let page = await abre(URLF + '#oportunidades', '2026-12-13');
await page.waitForSelector('#op-lista .op-card');
igual('Ordem pelo prazo mais próximo, contínuos no fim; o de prazo ultrapassado sai da lista', await ordem(page), ['e', 'a', 'b', 'c']);
igual('Arquivo: expirado no navegador + arquivo dos dados, do prazo mais recente para o mais antigo', await arq(page), ['d', 'f']);
igual('Arquivo fechado por defeito', await page.$eval('#op-arq', d => [d.hidden, d.open]), [false, false]);
igual('Etiquetas do prazo (dias, coral a 14 dias ou menos, contínua)', await page.$$eval('#op-lista .op-pz', l => l.map(e => [e.dataset.pz, e.classList.contains('urg'), e.textContent])),
  [['0', true, 'Termina hoje · 13 de dezembro de 2026'], ['7', true, 'Faltam 7 dias · 20 de dezembro de 2026'], ['50', false, 'Faltam 50 dias · 1 de fevereiro de 2027'], ['continuo', false, 'Candidatura contínua']]);
igual('Países elegíveis ou «Elegibilidade geral»', await page.$$eval('#op-lista [data-opp] dd', l => l.map(e => e.textContent)), ['Elegibilidade geral', 'Guiné-Bissau, Cabo Verde','Moçambique', 'Elegibilidade geral']);
igual('«Ligação à autora» só no concurso com ligacao_autora', await page.$$eval('#op-lista .op-card', l => l.filter(c => c.querySelector('[data-ligaut]')).map(c => c.dataset.op)), ['a']);
igual('«Candidatura de entidades europeias, com intervenção nos PALOP» só com candidatura_europeia', await page.$$eval('#op-lista .op-card', l => l.filter(c => c.querySelector('[data-opeu]')).map(c => [c.dataset.op, c.querySelector('[data-opeu]').textContent])), [['b', 'Candidatura de entidades europeias, com intervenção nos PALOP']]);
igual('Aviso oficial num separador novo', await page.$eval('[data-op="a"] .op-l a', a => [a.textContent.trim(), a.target, a.rel]), ['Ver o aviso oficial', '_blank', 'noopener noreferrer']);
igual('Nota final com critérios e declaração de interesses', await page.$$eval('#op-nota a', l => l.map(a => a.getAttribute('href'))), ['#criterios-oportunidades', '#declaracao-interesses']);
// Filtros
const filtra = async (k, v) => { await page.click(`[data-of="${k}"][data-v="${v}"]`); return ordem(page); };
igual('Filtro país: Cabo Verde (nominal + elegibilidade geral)', await filtra('p', 'cabo-verde'), ['e', 'a', 'c']);
igual('Filtro país + tipo', await filtra('t', 'subvencao'), ['a']);
igual('Filtros sem resultados', (await filtra('c', 'investigadores'), await page.$eval('#op-lista', e => e.textContent)), 'Nenhum concurso com estes filtros.');
await filtra('p', ''); await filtra('t', '');
igual('Filtro tipo de candidato', await filtra('c', 'investigadores'), ['b']);
await page.context().close();

// Expiração com outra data simulada (hoje = 21.12.2026): A e E saem
page = await abre(URLF + '#oportunidades', '2026-12-21');
await page.waitForSelector('#op-lista .op-card');
igual('Expiração (21.12.2026): A e E passam para o arquivo', [await ordem(page), await arq(page)], [['b', 'c'], ['a', 'e', 'd', 'f']]);
await page.context().close();

// Cartão de entrada no Início
page = await abre(URLF + '#inicio', '2026-12-13');
await page.waitForSelector('#i-op');
igual('Início: cartão com N concursos e o próximo prazo', await page.$eval('#i-op-l', e => e.textContent), '4 concursos abertos · o próximo prazo termina a 13 de dezembro de 2026');
await page.click('#i-op');
igual('Início: o cartão leva a #oportunidades', await page.evaluate(() => location.hash), '#oportunidades');
await page.context().close();

page = await abre(URLD + '#inicio', '2026-12-13');
await page.waitForSelector('#i-op');
igual('Início: posição do cartão (depois de «Escolha um país», antes das portas)', await page.evaluate(() => [...document.querySelectorAll('#v-inicio > section')].map(s => s.id).filter(id => ['i-escolha', 'i-oport', 'i-portas'].includes(id))), ['i-escolha', 'i-oport', 'i-portas']);
igual('Início: cartão a toda a largura, verde-escuro', await page.evaluate(() => { const a = document.getElementById('i-op'), w = a.closest('.wrap'); return [Math.abs(a.offsetWidth - w.clientWidth + parseFloat(getComputedStyle(w).paddingLeft) + parseFloat(getComputedStyle(w).paddingRight)) < 2, getComputedStyle(a).backgroundColor]; }), [true, 'rgb(4, 52, 44)']);
await page.goto(URLV + '#inicio');
 await page.waitForSelector('#i-op');
igual('Início: cartão sem concursos', await page.$eval('#i-op-l', e => e.textContent), 'Concursos e candidaturas abertas');
igual('Menu: «Oportunidades» como etiqueta verde-azulada', await page.$eval('#tab-oportunidades', e => [e.getAttribute('href'), getComputedStyle(e).backgroundColor, getComputedStyle(e).color]), ['#oportunidades', 'rgb(15, 110, 86)', 'rgb(255, 255, 255)']);
await page.context().close();

// Lista vazia e próxima revisão (dia 15 ou dia 1 seguinte)
for (const [hoje, prox] of [['2026-12-13', '15 de dezembro de 2026'], ['2026-12-15', '1 de janeiro de 2027'], ['2027-01-02', '15 de janeiro de 2027']]) {
  page = await abre(URLV + '#oportunidades', hoje);
  await page.waitForSelector('#op-lista [data-opvazio]');
  igual(`Lista vazia (hoje ${hoje})`, await page.$eval('[data-opvazio]', e => e.textContent), `De momento não há concursos abertos que cumpram os critérios. A próxima revisão é a ${prox}.`);
  await page.context().close();
}
page = await abre(URLV + '?lang=fr#oportunidades', '2026-12-13');
await page.waitForSelector('[data-opvazio]');
igual('Lista vazia em francês', await page.$eval('[data-opvazio]', e => e.textContent), I18['op.vazio'].fr.replace('{d}', '15 décembre 2026'));
igual('Topo verde-escuro e título traduzido', await page.$eval('#v-oportunidades .topo', e => [getComputedStyle(e).backgroundColor, e.querySelector('.tt').textContent]), ['rgb(4, 52, 44)', 'Opportunités']);
await page.context().close();

// Dados reais (data/oportunidades.json): os concursos abertos aparecem na página, pelo prazo
{
  const OPD = JSON.parse(readFileSync('data/oportunidades.json', 'utf8'));
  const hoje = new Date().toISOString().slice(0, 10);
  const esp = OPD.abertas.filter(o => o.prazo === 'continuo' || o.prazo >= hoje).sort((p, q) => (p.prazo === 'continuo') - (q.prazo === 'continuo') || (p.prazo < q.prazo ? -1 : p.prazo > q.prazo ? 1 : 0)).map(o => o.id);
  page = await abre(URLD + '#oportunidades', hoje);
  await page.waitForSelector('#op-lista > *');
  igual('Dados reais: concursos abertos de data/ na página, pelo prazo', await ordem(page), esp);
  for (const l of ['fr', 'en', 'es']) igual(`Dados reais: resumos traduzidos (${l})`, OPD.abertas.filter(o => !o['resumo_' + l]).map(o => o.id), []);
  igual('Dados reais: aviso oficial com endereço em cada concurso', OPD.abertas.filter(o => !/^https:\/\//.test(o.url || '')).map(o => o.id), []);
  await page.context().close();
}
// Metodologia e ausência nas páginas dos países e na visão regional
page = await abre(URLF + '#criterios-oportunidades', '2026-12-13');
await page.waitForSelector('#met-oportunidades');
igual('Metodologia: critérios de entrada', await page.$eval('#met-oportunidades', e => [e.querySelector('h2').textContent, e.querySelectorAll('li').length]), ['Oportunidades: critérios de entrada', 5]);
for (const h of ['#palop', ...P.map(c => '#pais/' + c.k + '/visao-geral')]) {
  await page.goto(URLF + h);
  await page.waitForTimeout(150);
  igual(`Sem oportunidades em ${h}`, await page.evaluate(() => document.querySelectorAll('#v-pais [data-op], #v-palop [data-op], #v-pais .op-card, #v-palop .op-card').length), 0);
}
await page.context().close();
await browser.close();

// Expiração no build: cópia temporária do projeto, com um concurso de prazo ultrapassado
{
  const d = mkdtempSync(join(tmpdir(), 'oport-build-'));
  for (const p of ['src', 'data', 'scripts']) mkdirSync(join(d, p));
  copyFileSync('src/template.html', join(d, 'src/template.html'));
  mkdirSync(join(d, 'src/fontes'));
  for (const f of ['oswald.woff2', 'ss3.woff2']) copyFileSync('src/fontes/' + f, join(d, 'src/fontes', f));
  copyFileSync('scripts/construir.mjs', join(d, 'scripts/construir.mjs'));
  for (const f of ['paises.json', 'sinais.json', 'atores.json', 'sistemas.json', 'site.json', 'radar.json', 'global-local.json', 'i18n.json', 'africa-geo.json']) copyFileSync('data/' + f, join(d, 'data', f));
  writeFileSync(join(d, 'data/oportunidades.json'), JSON.stringify({revisto: '2026-12-13', abertas: [{...base, id: 'velho', prazo: '2020-01-01'}, {...base, id: 'novo', prazo: 'continuo'}], arquivo: []}));
  execFileSync(process.execPath, ['scripts/construir.mjs'], {cwd: d, stdio: 'pipe'});
  const o = JSON.parse(readFileSync(join(d, 'data/oportunidades.json'), 'utf8'));
  const emb = JSON.parse(readFileSync(join(d, 'dist/index.html'), 'utf8').match(/const OP=(\{.*?\});\n/)[1]);
  igual('Build: concurso de prazo ultrapassado passa para o arquivo (data/ e HTML)', [o.abertas.map(x => x.id), o.arquivo.map(x => x.id), emb.abertas.map(x => x.id), emb.arquivo.map(x => x.id)], [['novo'], ['velho'], ['novo'], ['velho']]);
  rmSync(d, {recursive: true, force: true});
}
rmSync(tmp, {recursive: true, force: true});

console.log(`Oportunidades: ${n} verificações, ${dif.length} diferenças`);
for (const x of dif) console.log(x);
process.exit(dif.length ? 1 : 0);
