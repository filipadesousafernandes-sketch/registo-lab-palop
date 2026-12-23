// Junta o template, os dados e a geometria num único ficheiro dist/index.html
import {readFileSync, writeFileSync, mkdirSync} from 'fs';
const t = readFileSync('src/template.html', 'utf8');
const ler = f => JSON.stringify(JSON.parse(readFileSync(f, 'utf8'))); // valida o JSON
const dados = ler('data/paises.json');
const sinais = ler('data/sinais.json');
const atores = ler('data/atores.json');
const sistemas = ler('data/sistemas.json');
const site = ler('data/site.json');
const radar = ler('data/radar.json');
const globalLocal = ler('data/global-local.json');
const i18n = ler('data/i18n.json');
// Oportunidades: um concurso com prazo ultrapassado (anterior a hoje) passa de «abertas» para «arquivo», em data/ e no HTML
const OP = JSON.parse(readFileSync('data/oportunidades.json', 'utf8'));
{
  const d = new Date(), hoje = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const exp = OP.abertas.filter(o => o.prazo !== 'continuo' && o.prazo < hoje);
  if (exp.length) {
    OP.abertas = OP.abertas.filter(o => !exp.includes(o));
    OP.arquivo = [...exp, ...OP.arquivo];
    writeFileSync('data/oportunidades.json', JSON.stringify(OP, null, 2) + '\n');
    console.log('Oportunidades arquivadas (prazo ultrapassado): ' + exp.map(o => o.id).join(', '));
  }
}
const oport = JSON.stringify(OP);
const geo = readFileSync('data/africa-geo.json', 'utf8');
for (const m of ['__DADOS__', '__GEO__', '__SINAIS__', '__ATORES__', '__SISTEMAS__', '__SITE__', '__RADAR__', '__I18N__', '__GLOBAL__', '__OPORT__'])
  if (!t.includes(m)) throw new Error(`Marcador ${m} em falta em src/template.html`);
mkdirSync('dist', {recursive: true});
// Funções de substituição: evitam que "$" nos dados seja interpretado por String.replace
writeFileSync('dist/index.html', t.replace('__DADOS__', () => dados).replace('__GEO__', () => geo).replace('__SINAIS__', () => sinais).replace('__ATORES__', () => atores).replace('__SISTEMAS__', () => sistemas).replace('__SITE__', () => site).replace('__RADAR__', () => radar).replace('__I18N__', () => i18n).replace('__GLOBAL__', () => globalLocal).replace('__OPORT__', () => oport));
// Domínio próprio. O Pages publica por workflow e lê o domínio das definições do repositório; o ficheiro fica como registo
writeFileSync('dist/CNAME', 'labpalop.org\n');
console.log('dist/index.html gerado');
