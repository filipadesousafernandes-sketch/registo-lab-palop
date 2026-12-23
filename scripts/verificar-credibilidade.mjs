// Verifica as melhorias de credibilidade contra data/ (corre com npm run verificar):
// campos estado_nivel, dimensoes, instrumento e historico; números da página inicial calculados a partir dos dados
// (e os filtros para onde levam); matriz país × dimensão coerente com os documentos; etiquetas nas fichas;
// página «O que falta saber» gerada; fontes, histórico e revisão nos sinais; contexto de cada país; «Como citar».
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const ler = f => JSON.parse(readFileSync('data/' + f, 'utf8'));
const P = ler('paises.json'), SN = ler('sinais.json'), SY = ler('sistemas.json'), GL = ler('global-local.json'), AT = ler('atores.json'), SITE = ler('site.json');
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;
const NIV = ['vigor_publico', 'vigor_sem_texto', 'previsto', 'concluido', 'avaliacao', 'sem_info'];
const vigorPleno = d => d.estado_nivel === 'vigor_publico' && !d.adocao_por_confirmar;
const DIMS = ['gov', 'rede', 'qual', 'rh', 'equip', 'transp', 'sil', 'fin', 'reg'];

let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}

// Dados
const D = P.flatMap(c => [...c.docs.map((d, i) => ({...d, k: c.k, lista: 'd', i})), ...c.acts.map((d, i) => ({...d, k: c.k, lista: 'a', i}))]);
igual('estado_nivel válido em todos os documentos', D.filter(d => !NIV.includes(d.estado_nivel)).map(d => d.t), []);
igual('dimensoes válidas em todos os documentos', D.filter(d => !Array.isArray(d.dimensoes) || d.dimensoes.some(x => !DIMS.includes(x))).map(d => d.t), []);
igual('instrumento válido', D.filter(d => d.instrumento && !['plano_lab', 'lnde'].includes(d.instrumento)).map(d => d.t), []);
igual('historico em todos os sinais, a terminar na força atual', SN.sinais.filter(s => !Array.isArray(s.historico) || !s.historico.length || s.historico.at(-1).forca !== s.forca || s.historico.some(h => !/^\d{4}-\d{2}-\d{2}$/.test(h.data))).map(s => s.id), []);
igual('fontes classificadas (primária / independente)', SN.sinais.flatMap(s => [...s.fontes, ...(s.indicios || []).filter(i => i.tipo !== 'inferência')].filter(x => typeof x.primaria !== 'boolean' || typeof x.independente !== 'boolean').map(x => s.id + ' · ' + (x.nome || x.fonte))), []);
igual('Contexto de cada país em sistemas.json', SY.paises.filter(p => !p.contexto_pais || !['LIC', 'LMC', 'UMC', 'HIC'].includes(p.contexto_pais.rendimento) || !['elegivel', 'transicao', 'nao_elegivel'].includes(p.contexto_pais.fundo_global)).map(p => p.k), []);
igual('Fontes e data do contexto', [!!SY.contexto_pais?.rendimento_fonte?.[0]?.url, !!SY.contexto_pais?.fundo_global_fonte?.[0]?.url, /^\d{4}-\d{2}-\d{2}$/.test(SY.contexto_pais?.consultado || '')], [true, true, true]);
const MP = GL.entradas.find(e => e.id === 'maputo-2008');
igual('Entrada Maputo 2008 (decisão, 2008, fontes da OMS)', MP && [MP.tipo, MP.data.slice(0, 4), MP.fontes.every(f => /who\.int/.test(f.url))], ['decisao', '2008', true]);

const semTexto = d => !d.u || /texto(?: integral)? (?:não|nao) (?:disponível|publicado)|não publicado|texto não disponível/i.test(d.es || '');
const celula = (k, dm) => { const L = D.filter(d => d.k === k && d.dimensoes.includes(dm)); return L.some(vigorPleno) ? 'cheio' : L.some(d => ['vigor_publico', 'vigor_sem_texto', 'previsto'].includes(d.estado_nivel)) ? 'vazio' : 'nada'; };
const n1 = new Set(D.filter(d => d.instrumento === 'plano_lab' && vigorPleno(d)).map(d => d.k)).size;
const n2 = new Set(D.filter(d => d.instrumento === 'lnde').map(d => d.k)).size;
const n3 = D.filter(semTexto).length;

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); }
const page = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
const erros = [];
page.on('pageerror', e => erros.push(e.message));

// Registo: números calculados (distribuição do que é publicamente visível)
await page.goto(BASE + '#tema/registo');
await page.waitForSelector('#r-nums .inum');
const nums = await page.$$eval('#r-nums .inum', l => l.map(a => [a.dataset.in, a.querySelector('b').firstChild.textContent.trim(), (a.querySelector('b small') || {}).textContent || '', a.getAttribute('href')]));
igual('Números do Registo', nums, [
  ['n1', String(n1), 'de ' + P.length, '#documentos/instrumento/plano_lab/nivel/vigor_publico'],
  ['n2', String(n2), 'de ' + P.length, '#documentos/instrumento/lnde'],
  ['n3', String(n3), 'de ' + D.length, '#documentos/texto/nao'],
  ['n4', '2008', '', '#g-maputo-2008']]);
igual('Frase por baixo dos números e ligação às lacunas', await page.$eval('#r-numeros .inum-nota', e => [e.querySelector('span').textContent, e.querySelector('a').getAttribute('href')]), ['O registo mede o que é publicamente visível, não o que existe.', '#lacunas']);
// Cada número leva ao filtro com o número certo de documentos
const esperadoFiltro = {n1: D.filter(d => d.instrumento === 'plano_lab' && vigorPleno(d)), n2: D.filter(d => d.instrumento === 'lnde'), n3: D.filter(semTexto)};
for (const [id, , , href] of nums.slice(0, 3)) {
  await page.goto(BASE + href);
  await page.waitForSelector('#documentos');
  igual(`Número ${id} → filtro do Registo`, await page.evaluate(() => [document.body.dataset.view, document.querySelectorAll('#d-lista .ditem').length, document.getElementById('d-ativo').hidden]), ['registo', esperadoFiltro[id].length, false]);
}
await page.goto(BASE + '#g-maputo-2008');
await page.waitForSelector('#g-maputo-2008');
igual('2008 → entrada Maputo em «Do global ao local»', await page.evaluate(() => !document.getElementById('sp-global').hidden), true);

// Registo: matriz e lista
await page.goto(BASE + '#documentos');
await page.waitForSelector('#d-matriz button');
igual('Sem filtro, a lista de documentos fica fechada', await page.$$eval('#d-lista .ditem', l => l.length), 0);
const cels = await page.$$eval('#d-matriz button', l => l.map(b => [b.dataset.dm, b.dataset.dp, b.dataset.cel]));
igual('Matriz coerente com os documentos', cels, DIMS.flatMap(dm => P.map(c => [dm, c.k, celula(c.k, dm)])));
igual('Nota das dimensões por analisar', await page.$eval('#d-nota', e => e.textContent), `Dimensões atribuídas a partir do resumo de cada documento; ${D.filter(d => !d.dimensoes.length).length} documentos ainda por analisar.`);
igual('Avaliações fora da matriz e adoção por confirmar visível', [D.filter(d => d.estado_nivel === 'avaliacao').length > 0, D.filter(d => d.adocao_por_confirmar).length], [true, 4]);
igual('Legenda da matriz', await page.$$eval('#d-leg span', l => l.length), 3);
for (const [dm, k] of [['rede', 'angola'], ['fin', 'mocambique'], ['reg', 'sao-tome']]) {
  await page.click(`#d-matriz [data-dm="${dm}"][data-dp="${k}"]`);
  igual(`Célula ${k} × ${dm} filtra o Registo`, await page.$$eval('#d-lista .ditem', l => l.map(x => x.dataset.dk)), D.filter(d => d.k === k && d.dimensoes.includes(dm)).map(d => d.k));
  await page.click(`#d-matriz [data-dm="${dm}"][data-dp="${k}"]`);
}
for (const nv of NIV) {
  await page.click(`[data-df="nivel"][data-v="${nv}"]`);
  igual(`Filtro de estado ${nv}`, await page.$$eval('#d-lista .ditem', l => l.map(x => x.dataset.dn)), D.filter(d => d.estado_nivel === nv).map(() => nv));
}
await page.click('[data-df="nivel"][data-v=""]');
for (const dm of DIMS) {
  await page.click(`[data-df="dim"][data-v="${dm}"]`);
  igual(`Filtro de dimensão ${dm}`, await page.$$eval('#d-lista .ditem', l => l.length), D.filter(d => d.dimensoes.includes(dm)).length);
}
// Fichas: etiqueta do estado e dimensões em cada documento; contexto do país
// (a ordem das fichas segue a vigência; a comparação é feita por título)
for (const c of P) {
  await page.goto(BASE + '#' + c.k);
  await page.waitForSelector('#ficha .doc');
  const vistos = await page.$$eval('#ficha .doc', l => l.map(d => [d.querySelector('h4').firstChild.textContent, d.querySelector('[data-nv]')?.dataset.nv, [...d.querySelectorAll('[data-dim]')].map(x => x.dataset.dim).join(',')]).sort());
  igual(`Ficha ${c.k}: «adoção por confirmar» visível`, await page.$$eval('#ficha .doc [data-adoc]', l => l.length), [...c.docs, ...c.acts].filter(d => d.adocao_por_confirmar).length);
  igual(`Ficha ${c.k}: estado e dimensões por documento`, vistos, [...c.docs, ...c.acts].map(d => [d.t, d.estado_nivel, d.dimensoes.join(',')]).sort());
  const p = SY.paises.find(x => x.k === c.k);
  igual(`Ficha ${c.k}: contexto do país`, await page.$eval('#ficha .pctx', e => e.textContent.includes('Banco Mundial') && e.textContent.includes('Fundo Global')), true);
  igual(`Ficha ${c.k}: grupo de rendimento`, await page.$eval('#ficha .pctx', e => e.textContent), `Banco Mundial: ${{LIC: 'rendimento baixo', LMC: 'rendimento médio-baixo', UMC: 'rendimento médio-alto', HIC: 'rendimento elevado'}[p.contexto_pais.rendimento]} (ano fiscal ${SY.contexto_pais.rendimento_ano.slice(2)}) · Fundo Global: ${{elegivel: 'elegível', transicao: 'em transição', nao_elegivel: 'não elegível'}[p.contexto_pais.fundo_global]}`);
}

// «O que falta saber»
const LAC = Object.fromEntries(P.map(c => [c.k, 0]));
for (const d of D) if (['sem_info', 'previsto'].includes(d.estado_nivel)) LAC[d.k]++;
for (const c of P) for (const dm of DIMS) if (celula(c.k, dm) === 'nada') LAC[c.k]++;
for (const e of GL.entradas) for (const c of P) if (!e.paises[c.k]?.texto) LAC[c.k]++;
for (const s of SN.sinais) if (s.incerteza) for (const k of s.paises) if (k in LAC) LAC[k]++;
await page.goto(BASE + '#lacunas');
await page.waitForSelector('#l-lista .lpais');
igual('Página «O que falta saber»: lacunas por país', await page.$$eval('#l-lista .lpais', l => l.map(s => [s.dataset.lp, s.querySelectorAll('[data-lt]').length])), P.map(c => [c.k, LAC[c.k]]));
// Estrutura: grupos por tipo, por esta ordem e só quando têm itens; sem etiqueta repetida em cada item; índice com os seis países
{
  const tipos = k => {
    const o = [];
    if (D.some(d => d.k === k && ['sem_info', 'previsto'].includes(d.estado_nivel))) o.push('doc');
    if (SN.sinais.some(s => s.incerteza && s.paises.includes(k))) o.push('sinal');
    if (DIMS.some(dm => celula(k, dm) === 'nada')) o.push('matriz');
    if (GL.entradas.some(e => !e.paises[k]?.texto)) o.push('global');
    return o;
  };
  igual('«O que falta saber»: grupos por país e por ordem', await page.$$eval('#l-lista .lpais', l => l.map(s => [s.dataset.lp, [...s.querySelectorAll('.lgr')].map(g => g.dataset.lg)])), P.map(c => [c.k, tipos(c.k)]));
  igual('«O que falta saber»: subtítulos dos grupos', await page.$eval('#l-lista .lpais', s => [...s.querySelectorAll('.lgr h4')].map(h => h.textContent)), tipos(P[0].k).map(g => ({doc: 'Documentos', sinal: 'Sinais', matriz: 'Dimensões sem documento identificado', global: 'Do global ao local'})[g]));
  igual('«O que falta saber»: sem etiqueta de tipo em cada item', await page.$$eval('#l-lista .lt', l => l.length), 0);
  igual('«O que falta saber»: dimensões e «Do global ao local» numa linha de etiquetas', await page.$$eval('#l-lista .lgr[data-lg="matriz"], #l-lista .lgr[data-lg="global"]', l => l.every(g => g.querySelectorAll('p.ltags').length === 1 && g.querySelectorAll('li').length === 0)), true);
  igual('«O que falta saber»: sinais com título e parágrafo fora da ligação', await page.$$eval('#l-lista .lsin', l => l.every(b => b.querySelector('a.lsin-t') && b.querySelector('p') && !b.querySelector('a p'))), true);
  igual('«O que falta saber»: índice só com os nomes dos seis países, sem contagens', await page.$$eval('#l-indice [data-lgo]', l => l.map(b => [b.dataset.lgo, b.textContent.trim(), /\d/.test(b.textContent)])), P.map(c => [c.k, c.n, false]));
  await page.click(`#l-indice [data-lgo="${P[3].k}"]`);
  igual('«O que falta saber»: o índice leva ao país', await page.$eval(`#lac-${P[3].k}`, e => { const r = e.getBoundingClientRect(); return r.top >= -2 && r.top < innerHeight; }), true);
}
igual('Página «O que falta saber»: total', await page.$eval('#l-count', e => e.textContent), `${Object.values(LAC).reduce((a, b) => a + b, 0)} lacunas nos seis países.`);
igual('Sem pedidos de contacto item a item nas lacunas', await page.$$eval('#l-lista a.lm, #l-lista [href^="mailto:"]', l => l.length), 0);
igual('Ligação na Metodologia', await page.evaluate(() => [...document.querySelectorAll('#metodologia a')].some(a => a.getAttribute('href') === '#lacunas')), true);

// Sinais: fontes, histórico, revisão, contestação e contexto dos países
await page.goto(BASE + '#sinais');
await page.waitForSelector('#s-cards .card');
for (const s of SN.sinais) {
  const U = new Map(); for (const x of [...s.fontes, ...(s.indicios || [])]) if ('primaria' in x) U.set(x.url || ('@' + (x.nome || x.fonte)), x);
  const L = [...U.values()];
  igual(`Sinal ${s.id}: fontes e independentes`, await page.$eval(`[data-sm="${s.id}"] [data-nf]`, e => [+e.dataset.nf, +e.dataset.ni]), [L.length, L.filter(x => x.independente).length]);
  igual(`Sinal ${s.id}: histórico`, await page.$eval(`[data-sm="${s.id}"] [data-hist]`, e => (e.textContent.match(/\d{2}\.\d{2}\.\d{4}/g) || []).length), s.historico.length);
  igual(`Sinal ${s.id}: contexto dos países`, await page.$$eval(`#s-${s.id} .pctx`, l => l.map(e => e.dataset.ctx)), s.paises.filter(k => SY.paises.some(p => p.k === k)));
  igual(`Sinal ${s.id}: sem botão de contacto no cartão`, await page.$$eval(`#s-${s.id} a.contest, #s-${s.id} [href^="mailto:"]`, l => l.length), 0);
}
igual('Tabela de critérios de força na Metodologia', await page.$$eval('table.crit tr', l => l.length), 3);

// Como citar (rodapé e metodologia), com a data da revisão mais recente
const rv = [SN.revisto, AT.revisto, SY.revisto, GL.revisto, readFileSync('src/template.html', 'utf8').match(/const REV='(\d{4}-\d{2}-\d{2})'/)[1]].sort().pop();
const MESL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const [a, m, d] = rv.split('-');
const cite = `Fernandes, F. S. (${a}). Lab PALOP: políticas públicas de laboratório clínico nos PALOP. Versão de ${+d} de ${MESL[m - 1]} de ${a}. https://labpalop.org.`;
igual('Como citar (rodapé e metodologia)', await page.evaluate(() => [document.getElementById('f-cite').textContent, document.getElementById('m-cite').textContent]), [cite, cite]);
// Nome, subtítulo, títulos das páginas, descrição, endereço canónico e domínio
const SUB = {pt: 'Políticas públicas de laboratório clínico nos PALOP', fr: 'Politiques publiques de laboratoire clinique dans les PALOP', en: 'Public policies for clinical laboratories in the PALOP countries', es: 'Políticas públicas de laboratorio clínico en los PALOP'};
const GBN = {pt: 'Guiné-Bissau', fr: 'Guinée-Bissau', en: 'Guinea-Bissau', es: 'Guinea-Bisáu'};
{
  const p2 = await browser.newPage({viewport: {width: 1400, height: 950}, reducedMotion: 'reduce'});
  for (const l of Object.keys(SUB)) {
    const q = l === 'pt' ? '' : '?lang=' + l;
    await p2.goto('about:blank'); await p2.goto(BASE + q); await p2.waitForSelector('#i-nums .inum');
    igual(`Nome e subtítulo (${l})`, await p2.evaluate(() => [document.querySelector('h1').textContent, document.querySelector('header .subt').textContent, document.title, document.querySelector('meta[name="description"]').content, document.querySelector('link[rel="canonical"]').href]), ['Lab PALOP', SUB[l], 'Lab PALOP · ' + SUB[l], SUB[l], 'https://labpalop.org/']);
    await p2.goto('about:blank'); await p2.goto(BASE + q + '#pais/guine-bissau/registo'); await p2.waitForSelector('#p-corpo [data-pd]');
    igual(`Título da página de país (${l})`, await p2.title(), 'Lab PALOP · ' + GBN[l]);
  }
  await p2.close();
  igual('CNAME em dist/', readFileSync('dist/CNAME', 'utf8').trim(), 'labpalop.org');
  const ANTIGOS = /github\.io|Políticas públicas e planos nacionais de laboratório|Registo das políticas públicas|Registo de políticas laboratoriais/;
  igual('Sem o nome nem o endereço antigos', ['src/template.html', 'data/i18n.json', 'data/site.json', 'dist/index.html'].filter(f => ANTIGOS.test(readFileSync(f, 'utf8'))), []);
}
igual('Declaração de interesses', await page.evaluate(() => document.querySelector('[data-i18n="h083"]').textContent.includes('O registo não avalia projetos nem organizações, incluindo aqueles em que a autora participa ou que os financiam.')), true);
// Ordem das listas de documentos: estado (em vigor com texto, em vigor sem texto, previstos, concluídos, avaliações, sem informação)
// e, dentro de cada estado, do mais recente para o mais antigo pelo início do período; separador antes de cada grupo
const ORD = ['vigor_publico', 'vigor_sem_texto', 'previsto', 'concluido', 'avaliacao', 'sem_info'];
const anoIni = d => { const m = String(d.per || '').match(/\b(?:19|20)\d{2}\b/) || String(d.es || '').match(/\b(?:19|20)\d{2}\b/); return m ? +m[0] : 0; };
const ordena = L => [...L].sort((p, q) => ORD.indexOf(p.estado_nivel) - ORD.indexOf(q.estado_nivel) || anoIni(q) - anoIni(p));
const lerEls = l => l.map(e => e.classList.contains('dsep') ? ['sep', e.dataset.g] : ['doc', e.querySelector('h4').firstChild.textContent]);
const esperadoLista = L => { const o = []; let g = null; for (const d of ordena(L)) { if (d.estado_nivel !== g) o.push(['sep', d.estado_nivel]); g = d.estado_nivel; o.push(['doc', d.t]); } return o; };
for (const c of P) {
  await page.goto(BASE + '#' + c.k);
  await page.waitForSelector('#ficha .doc');
  const listas = await page.$$('#ficha .docs');
  igual(`Ordem · Registo (tema) · ${c.k} · instrumentos`, await listas[0].$$eval('.dsep, .doc', lerEls), esperadoLista(c.docs));
  igual(`Ordem · Registo (tema) · ${c.k} · planos de ação`, await listas[1].$$eval('.dsep, .doc', lerEls), esperadoLista(c.acts));
  await page.goto(BASE + '#pais/' + c.k + '/registo');
  await page.waitForSelector('#p-corpo [data-pd]');
  igual(`Ordem · País · ${c.k} · registo`, await page.$$eval('#p-corpo .docs > .dsep, #p-corpo .docs > .doc', lerEls), esperadoLista([...c.docs, ...c.acts]));
  await page.goto(BASE + '#pais/' + c.k + '/visao-geral');
  const lab = ordena([...c.docs, ...c.acts].filter(d => d.instrumento === 'plano_lab'))[0];
  igual(`Ordem · País · ${c.k} · instrumento laboratorial principal`, await page.$eval('[data-pv="lab"] p b', e => e.firstChild.textContent).catch(() => null), lab ? lab.t : null);
}
await page.goto(BASE + '#documentos/texto/nao');
await page.waitForSelector('#d-lista .ditem');
igual('Ordem · Registo (tema) · lista filtrável', await page.$$eval('#d-lista > .dsep, #d-lista > .ditem', lerEls), esperadoLista(D.filter(semTexto)));
// Nota «Como ler os sinais» (texto das escalas de data/sinais.json) e definições nas etiquetas de força e horizonte
{
  const EF = SN.escala_forca, EH = SN.escala_horizonte;
  const minI = s => s.charAt(0).toLowerCase() + s.slice(1);
  const notaOk = txt => ['fraco', 'emergente', 'consolidado'].every(f => txt.includes(minI(EF[f]))) && ['curto', 'medio', 'longo'].every(h => txt.includes(minI(EH[h]))) && txt.startsWith('Um sinal é uma mudança observável');
  for (const [h, sel, modo] of [['#pais/guine-bissau/visao-geral', '[data-pv="sinais"] .snota', 'fechada'], ['#pais/guine-bissau/sinais', '#p-corpo .snota', 'aberta'], ['#palop', '#pal-snota .snota', 'aberta']]) {
    await page.goto(BASE + h);
    await page.waitForSelector(sel);
    const v = await page.$eval(sel, e => ({modo: e.dataset.snota, aberta: e.tagName === 'DETAILS' ? e.open : true, resumo: e.querySelector('summary')?.textContent || null, txt: e.querySelector('p').textContent, link: e.querySelector('a').getAttribute('href')}));
    igual(`Nota dos sinais em ${h}: ${modo}`, [v.modo, v.aberta, v.resumo, v.link], [modo, modo === 'aberta', modo === 'fechada' ? 'Como ler os sinais' : null, '#sinais-metodologia']);
    igual(`Nota dos sinais em ${h}: usa as escalas de data/sinais.json`, notaOk(v.txt), true);
  }
  await page.click('[data-pv="sinais"] .snota summary').catch(() => {});
  await page.goto(BASE + '#pais/guine-bissau/visao-geral');
  await page.click('[data-pv="sinais"] .snota summary');
  igual('Nota dos sinais na Visão geral abre ao clicar', await page.$eval('[data-pv="sinais"] .snota', e => e.open), true);
  await page.goto(BASE + '#tema/sinais');
  await page.waitForSelector('#s-cards .card');
  igual('Etiquetas de força com a definição (title e aria-describedby)', await page.$$eval('#s-cards .card .cfoot [data-def="f"]', l => l.map(e => [e.title, document.getElementById(e.getAttribute('aria-describedby')).textContent])),
    SN.sinais.map(s => [EF[s.forca], EF[s.forca]]));
  igual('Etiquetas de horizonte com a definição', await page.$$eval('#s-cards .card .cfoot [data-def="h"]', l => l.map(e => e.title)),
    SN.sinais.map(s => s.horizonte_fim ? EH[s.horizonte] + ' / ' + EH[s.horizonte_fim] : EH[s.horizonte]));
}
// Declaração de interesses, «Ligação à autora» e «A autora participa neste projeto»
{
  const I18 = ler('i18n.json');
  const D = I18.html.h083, U = I18.ui;
  const AU = AT;
  igual('Declaração de interesses: nomes próprios no original nas quatro línguas', ['pt', 'fr', 'en', 'es'].map(l => ['Novos Horizontes para Cuidados Especializados e Telemedicina na Guiné-Bissau II', 'Hospital Militar Principal', 'Associação Hemato Pa Bô'].every(n => D[l].includes(n))), [true, true, true, true]);
  igual('Declaração de interesses: sem o projeto triangular de Moçambique', ['pt', 'fr', 'en', 'es'].map(l => /triangula|tumores|Ibero/i.test(D[l])), [false, false, false, false]);
  for (const l of ['pt', 'fr', 'en', 'es']) {
    await page.goto(BASE + (l === 'pt' ? '' : '?lang=' + l) + '#inicio');
    await page.waitForSelector('#i-decl');
    igual(`Declaração no Início (${l})`, (await page.$eval('#i-decl', e => e.textContent)).trim(), D[l]);
    await page.goto(BASE + (l === 'pt' ? '' : '?lang=' + l) + '#declaracao-interesses');
    await page.waitForSelector('#met-interesses');
    const m = await page.$eval('#met-interesses', e => ({h: e.querySelector('h2').textContent, p: [...e.querySelectorAll('p')].map(p => p.textContent)}));
    igual(`Metodologia: secção da declaração e regra (${l})`, [m.h, m.p[0], m.p[1]], [U['au.titulo'][l], D[l], U['au.regra'][l]]);
    igual(`Metodologia sem a declaração repetida da nota dos Atores (${l})`, await page.$$eval('#m-corpo [data-decl]', x => x.length), 0);
  }
  const LA = AU.atores.filter(a => a.ligacao_autora).map(a => a.id);
  await page.goto(BASE + '#tema/atores');
  await page.waitForSelector('#a-groups .agh');
  while (await page.$('#a-groups .agh[aria-expanded="false"]')) await page.click('#a-groups .agh[aria-expanded="false"]');
  igual('Infografia: «Ligação à autora» nos atores com ligacao_autora', await page.$$eval('#a-groups .aa', l => l.filter(b => b.querySelector('[data-ligaut]')).map(b => b.dataset.ai).sort()), LA.slice().sort());
  for (const [k, L] of Object.entries(AU.ligacoes.reduce((o, l) => ((o[l.pais] = o[l.pais] || []).push(l), o), {}))) {
    await page.goto(BASE + '#pais/' + k + '/atores');
    await page.waitForSelector('#p-corpo .llist');
    const v = await page.$$eval('#p-corpo .lrow', l => l.map(r => [!!r.querySelector('.lr-h [data-ligaut]'), !!r.querySelector('[data-part]')]));
    const exp = L.map(l => [LA.includes(l.ator), !!l.participacao_autora]);
    igual(`Atores de ${k}: etiquetas de ligação e de participação da autora`, v.map(x => x.join()).sort(), exp.map(x => x.join()).sort());
  }
  await page.goto(BASE + '#pais/guine-bissau/atores');
  await page.waitForSelector('#p-corpo [data-part] a');
  igual('«A autora participa neste projeto» leva à declaração', await page.$eval('#p-corpo [data-part] a', a => [a.textContent, a.getAttribute('href')]), [U['au.part'].pt, '#declaracao-interesses']);
}
// Contacto único: o endereço aparece uma vez por página ou secção, nunca item a item
const MAIL = 'mailto:' + SITE.contacto;
igual('Contacto definido em data/site.json', SITE.contacto, 'lab_sabi@protonmail.com');
for (const l of ['pt', 'fr', 'en', 'es']) {
  const q = l === 'pt' ? '' : '?lang=' + l;
  for (const [h, sel, rot] of [['#lacunas', '#l-contacto .cnota', 'O que falta saber'], ['#tema/sinais', '#s-contacto .cnota', 'Sinais (tema)'], ['#pais/angola/falta-saber', '#p-corpo .cnota', 'País · o que falta saber'],
    ['#pais/angola/sinais', '#p-corpo .cnota', 'País · sinais'], ['#metodologia', '#met-contacto .cnota', 'Metodologia · Correções e contributos'], ['#tema/registo', '#f-contacto', 'Rodapé'], ['#inicio', '#i-contacto', 'Rodapé da abertura']]) {
    await page.goto(BASE + q + h);
    await page.waitForTimeout(80);
    igual(`[${l}] ${rot}: uma nota com o endereço`, await page.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).map(e => [...e.querySelectorAll('a[href^="mailto:"]')].map(a => [a.getAttribute('href'), a.textContent])), sel), [[[MAIL, SITE.contacto]]]);
    igual(`[${l}] ${rot}: sem botões de contacto por item`, await page.$$eval('#app a.contest, #app a.lm', x => x.filter(e => e.offsetParent).length), 0);
  }
}
igual('Erros de JavaScript', erros, []);

await browser.close();
console.log(`Credibilidade: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
