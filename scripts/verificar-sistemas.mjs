// Verifica o separador «Sistemas de saúde» contra data/sistemas.json (corre com npm run verificar).
// Para cada país abre #sistemas-<país>, clica em cada nível e compara estruturas, etiquetas,
// segmentos da barra (que têm de somar 100%), números e causas de DALYs com o ficheiro.
// Sem argumento verifica dist/index.html; com um endereço (por ex. o site público) verifica esse endereço.
import {readFileSync} from 'fs';
import {resolve} from 'path';
import {pathToFileURL} from 'url';
import {chromium} from 'playwright';

const SY = JSON.parse(readFileSync('data/sistemas.json', 'utf8'));
const BASE = process.argv[2] || pathToFileURL(resolve('dist/index.html')).href;

// Formato português, escrito aqui de forma independente do template
const pt = (n, d = 0) => { const [i, f] = Number(n).toFixed(d).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (f ? ',' + f : ''); };
const norm = s => s.replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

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
const page = await browser.newPage({viewport: {width: 1400, height: 1000}});
const erros = [];
page.on('pageerror', e => erros.push(e.message));
await page.goto(BASE + '#sistemas');
await page.waitForSelector('#y-box [data-yn]');
igual('Menu: ordem dos itens', await page.$$eval('#menu .mi', l => l.map(a => a.textContent.trim())), ['Início', 'Países', 'Por tema', 'Do global ao local', 'Radar', 'Oportunidades', 'Metodologia']);
igual('Menu «Por tema»: ordem', await page.$$eval('#dd-temas a', l => l.map(a => a.textContent.trim())), ['Registo', 'Sistemas de saúde', 'Atores', 'Sinais e tendências']);
igual('País selecionado por defeito', await page.$eval('[data-yp][aria-pressed=true]', b => b.dataset.yp), 'guine-bissau');

for (const p of SY.paises) {
  const r = `[${p.nome}]`;
  await page.evaluate(h => { location.hash = h; }, 'sistemas-' + p.k);
  await page.waitForFunction(k => document.querySelector(`[data-yp="${k}"]`)?.getAttribute('aria-pressed') === 'true', p.k);
  igual(`${r} separador ativo`, await page.$eval('#tab-sistemas', a => a.getAttribute('aria-current')), 'page');
  igual(`${r} níveis`, await page.$$eval('[data-yn]', l => l.map(b => b.textContent.trim())), p.niveis.map(x => x.nivel));
  igual(`${r} primeiro nível selecionado`, await page.$$eval('[data-yn]', l => l.map(b => b.getAttribute('aria-pressed') === 'true')), p.niveis.map((x, i) => i === 0));
  const larg = await page.$$eval('[data-yn]', l => l.map(b => b.getBoundingClientRect().width));
  igual(`${r} pirâmide: cada nível mais largo do que o anterior`, larg.every((w, i) => i === 0 || w > larg[i - 1]), true);

  for (let i = 0; i < p.niveis.length; i++) {
    const nv = p.niveis[i];
    await page.click(`[data-yn="${i}"]`);
    const d = await page.$eval('#y-det', e => ({
      nome: e.querySelector('h3').textContent, desc: e.querySelector('p').textContent,
      estr: [...e.querySelectorAll('.yestr li')].map(x => x.textContent),
      tags: [...e.querySelectorAll('.ytag')].map(x => [x.textContent, x.dataset.c, x.classList.contains('nc')])
    }));
    igual(`${r} ${nv.nivel}: nome e descrição`, [d.nome, d.desc], [nv.nivel, nv.descricao]);
    igual(`${r} ${nv.nivel}: estruturas`, d.estr, nv.estruturas);
    igual(`${r} ${nv.nivel}: etiquetas de laboratório`, d.tags, nv.laboratorio.map(l => [l.t + (l.confirmado ? '' : ' · a confirmar'), l.confirmado ? '1' : '0', !l.confirmado]));
  }

  const f = p.financiamento;
  const outra = Math.round((100 - f.publica_domestica_pct - f.externa_pct - f.pagamento_direto_pct) * 10) / 10;
  const seg = await page.$$eval('[data-seg]', l => l.map(s => [s.dataset.seg, +s.dataset.v, parseFloat(s.style.width), s.textContent]));
  igual(`${r} segmentos da barra`, seg.map(s => [s[0], s[1]]), [['pub', f.publica_domestica_pct], ['ext', f.externa_pct], ['dir', f.pagamento_direto_pct], ['out', outra]]);
  igual(`${r} barra soma 100%`, Math.round(seg.reduce((a, s) => a + s[1], 0) * 10) / 10, 100);
  igual(`${r} larguras dos segmentos somam 100%`, Math.round(seg.reduce((a, s) => a + s[2], 0) * 10) / 10, 100);
  igual(`${r} percentagens dentro dos segmentos (só ≥ 8%)`, seg.map(s => norm(s[3])), seg.map(s => s[1] >= 8 ? pt(s[1], 1) + '%' : ''));
  igual(`${r} legenda da barra`, (await page.$$eval('[data-leg] b', l => l.map(b => b.textContent))).map(norm), seg.map(s => pt(s[1], 1) + '%'));
  igual(`${r} título com o ano do financiamento`, (await page.$$eval('#y-box h2', l => l.map(h => h.textContent)))[1], `Quem paga a despesa corrente em saúde (${f.ano})`);

  const c = p.contexto, m = c.populacao_2024 / 1e6;
  const num = await page.$$eval('#y-pc,#y-pib,#y-popv,#y-ev,#y-m5,#y-uhc', l => l.map(b => b.textContent));
  igual(`${r} números`, num.map(norm), [`${pt(f.despesa_pc_usd)} USD`, `${pt(f.despesa_pib_pct, 1)} %`, `${pt(m, m < 1 ? 2 : 1)} milhões`, `${pt(c.esperanca_vida_2024, 1)} anos`, pt(c.mort_menos5_2024, 1), `${pt(c.uhc_2023)} em 100`]);
  const anos = await page.$$eval('.ynums .big span,.ycards .big span', l => l.map(s => (s.textContent.match(/\((\d{4})\)$/) || [])[1]));
  igual(`${r} cada número com o seu ano`, anos, [f.ano, f.ano, 2024, 2024, 2024, 2023].map(String));

  const dal = await page.$$eval('[data-dal]', l => l.map(x => [x.querySelector('.c').textContent, x.querySelector('.n').textContent, parseFloat(x.querySelector('.t>div').style.width)]));
  igual(`${r} DALYs (causa e número)`, dal.map(x => [x[0], norm(x[1])]), p.dalys_2023.map(d => [d.causa, pt(d.dalys)]));
  igual(`${r} DALYs (largura relativa à primeira causa)`, dal.map(x => x[2]), p.dalys_2023.map(d => +(d.dalys / p.dalys_2023[0].dalys * 100).toFixed(1)));
}

igual('Erros de JavaScript na página', erros, []);
await browser.close();
console.log(`Sistemas de saúde: ${n} verificações, ${dif.length} diferenças`);
if (dif.length) { console.log(dif.join('\n')); process.exitCode = 1; }
