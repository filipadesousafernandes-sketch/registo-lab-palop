// Verifica o separador Atores de dist/index.html contra data/atores.json (npm run verificar).
// Abre a página num navegador sem janela, abre todos os grupos e, para cada filtro de papel,
// clica em cada país e em cada ator, comparando o que o site mostra com o que os dados dizem.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const AT = JSON.parse(readFileSync('data/atores.json', 'utf8'));
const PAISES = JSON.parse(readFileSync('data/paises.json', 'utf8'));
const nomePais = Object.fromEntries(PAISES.map(c => [c.k, c.n]));
const nomeAtor = Object.fromEntries(AT.atores.map(a => [a.id, a.nome]));

// Regras do CLAUDE.md, escritas aqui de forma independente do template
const PAPEIS = [['', 'Todos', null], ['fin', 'Financiamento', /financ|doa/], ['imp', 'Implementação', /implement/],
  ['apo', 'Apoio técnico', /apoio|enquadr|investig/], ['coo', 'Coordenação', /coord|gest|parceiro/], ['for', 'Formação', /forma/]];
const GRUPO = {'Cooperação bilateral': 'bil', 'Multilateral': 'mul', 'Organização regional': 'mul', 'ONG': 'ong', 'Fundação': 'ong',
  'Governo': 'gov', 'Instituto público': 'gov', 'Instituto público de investigação': 'gov', 'Academia': 'aca',
  'Instituto de investigação': 'aca', 'Associação profissional': 'aca', 'ONG/academia': 'aca', 'Setor privado': 'pri'};
const GRUPOS = ['bil', 'mul', 'ong', 'gov', 'aca', 'pri'];
const grupoDe = Object.fromEntries(AT.atores.map(a => [a.id, GRUPO[a.tipo]]));

let n = 0;
const dif = [];
function igual(rotulo, visto, esperado) {
  n++;
  const a = JSON.stringify(visto), b = JSON.stringify(esperado);
  if (a !== b) dif.push(`${rotulo}\n    site:  ${a}\n    dados: ${b}`);
}
const ord = l => [...l].sort((p, q) => p.localeCompare(q, 'pt'));
const linha = l => [nomeAtor[l.ator], l.papel, l.periodo, l.objeto].join(' | ');

let browser;
try { browser = await chromium.launch(); }
catch { browser = await chromium.launch({channel: 'msedge'}); } // navegador do Playwright não instalado: usar o Edge do sistema
const page = await browser.newPage({viewport: {width: 1400, height: 1000}});
const erros = [];
page.on('pageerror', e => erros.push(e.message));
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço
await page.goto((process.argv[2] || pathToFileURL(resolve('dist/index.html')).href) + '#atores');
await page.waitForSelector('#a-ifg .agh');

// Estado visível do separador, lido do DOM numa só chamada
const estado = () => page.evaluate(() => {
  const txt = el => el ? el.textContent.trim() : '';
  return {
    realcados: [...document.querySelectorAll('.aa.on')].map(b => b.dataset.ai),
    premido: [...document.querySelectorAll('.aa[aria-pressed=true]')].map(b => b.dataset.ai),
    circulos: Object.fromEntries([...document.querySelectorAll('.cty')].map(b => [b.dataset.cp, +txt(b.querySelector('.dot'))])),
    acesos: [...document.querySelectorAll('.cty.lit')].map(b => b.dataset.cp),
    etiquetas: Object.fromEntries([...document.querySelectorAll('.agh')].map(b => [b.dataset.tg, b.querySelector('.tag') ? parseInt(txt(b.querySelector('.tag'))) : 0])),
    abertos: [...document.querySelectorAll('.agh')].map(b => b.getAttribute('aria-expanded') === 'true' && !document.getElementById(b.getAttribute('aria-controls')).hidden),
    curvas: document.querySelectorAll('#a-svg .ln').length,
    curvasGrupo: document.querySelectorAll('#a-svg .ln.g').length,
    linhas: [...document.querySelectorAll('.lrow')].map(r => ({
      ator: txt(r.querySelector('.lr-h b')), pais: txt(r.querySelector('.lr-h .pb')), papel: txt(r.querySelector('.lr-pap')),
      periodo: txt(r.querySelector('.lr-per')), objeto: txt(r.querySelector('.lr-o')).replace(/Ver no Registo$/, '').trim()})),
    resumo: txt(document.querySelector('.asum'))
  };
});

// 1. Grupos fechados: uma curva por grupo com atores ligados
for (const [r, rot, re] of PAPEIS) {
  await page.click(`[data-ar="${r}"]`);
  const LF = AT.ligacoes.filter(l => !re || re.test(l.papel.toLowerCase()));
  for (const k of Object.keys(nomePais)) {
    await page.click(`[data-cp="${k}"]`);
    const s = await estado(), A = new Set(LF.filter(l => l.pais === k).map(l => l.ator));
    const g = GRUPOS.filter(x => [...A].some(a => grupoDe[a] === x)).length;
    igual(`[${rot}] ${nomePais[k]}, grupos fechados: curvas`, [s.curvas, s.curvasGrupo], [g, g]);
  }
}

// 2. Abrir todos os grupos (só com clique no cabeçalho)
for (const g of GRUPOS) await page.click(`[data-tg="${g}"]`);
igual('Todos os grupos abertos', (await estado()).abertos, GRUPOS.map(() => true));

for (const [r, rot, re] of PAPEIS) {
  await page.click(`[data-ar="${r}"]`);
  const LF = AT.ligacoes.filter(l => !re || re.test(l.papel.toLowerCase()));
  const circ = Object.fromEntries(Object.keys(nomePais).map(k => [k, new Set(LF.filter(l => l.pais === k).map(l => l.ator)).size]));

  // 2a. Cada país
  for (const k of Object.keys(nomePais)) {
    await page.click(`[data-cp="${k}"]`);
    const s = await estado(), L = LF.filter(l => l.pais === k), A = [...new Set(L.map(l => l.ator))];
    const p = `[${rot}] ${nomePais[k]}`;
    igual(`${p}: atores realçados`, ord(s.realcados), ord(A));
    igual(`${p}: números nos círculos`, s.circulos, circ);
    igual(`${p}: etiquetas «N ligados»`, s.etiquetas, Object.fromEntries(GRUPOS.map(g => [g, A.filter(a => grupoDe[a] === g).length])));
    igual(`${p}: número de curvas`, s.curvas, A.length);
    igual(`${p}: linhas do detalhe`, ord(s.linhas.map(x => [x.ator, x.papel, x.periodo, x.objeto].join(' | '))), ord(L.map(linha)));
    igual(`${p}: resumo`, s.resumo.replace(/\s*\(papel:.*\)$/, ''), `${nomePais[k]} · ${L.length} ${L.length === 1 ? 'ligação' : 'ligações'} · ${A.length} ${A.length === 1 ? 'ator' : 'atores'}`);
  }

  // 2b. Cada ator
  for (const a of AT.atores) {
    await page.click(`[data-ai="${a.id}"]`);
    const s = await estado(), L = LF.filter(l => l.ator === a.id), P = [...new Set(L.map(l => l.pais))];
    const p = `[${rot}] ${a.nome}`;
    igual(`${p}: ator selecionado`, s.premido, [a.id]);
    igual(`${p}: países acesos`, ord(s.acesos), ord(P));
    igual(`${p}: número de curvas`, s.curvas, P.length);
    igual(`${p}: linhas do detalhe (país, papel, período, objeto)`, ord(s.linhas.map(x => [x.pais, x.papel, x.periodo, x.objeto].join(' | '))),
      ord(L.map(l => [nomePais[l.pais], l.papel, l.periodo, l.objeto].join(' | '))));
    igual(`${p}: papéis`, ord([...new Set(s.linhas.map(x => x.papel))]), ord([...new Set(L.map(l => l.papel))]));
  }
}

// 3. Fechar todos os grupos outra vez
for (const g of GRUPOS) await page.click(`[data-tg="${g}"]`);
igual('Todos os grupos fechados', (await estado()).abertos, GRUPOS.map(() => false));
igual('Erros de JavaScript na página', erros, []);
await browser.close();

console.log(`${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
