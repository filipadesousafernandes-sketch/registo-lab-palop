// Junta o template, os dados e a geometria num único ficheiro dist/index.html
import {readFileSync, writeFileSync, mkdirSync} from 'fs';
import {createHash} from 'crypto';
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
for (const m of ['__DADOS__', '__GEO__', '__SINAIS__', '__ATORES__', '__SISTEMAS__', '__SITE__', '__RADAR__', '__I18N__', '__GLOBAL__', '__OPORT__', '__CSP__', '__F_OSWALD__', '__F_SS3__'])
  if (!t.includes(m)) throw new Error(`Marcador ${m} em falta em src/template.html`);
mkdirSync('dist', {recursive: true});
// Funções de substituição: evitam que "$" nos dados seja interpretado por String.replace
const b64 = f => readFileSync('src/fontes/' + f + '.woff2').toString('base64');
let html = t.replace('__F_OSWALD__', () => b64('oswald')).replace('__F_SS3__', () => b64('ss3')).replace('__DADOS__', () => dados).replace('__GEO__', () => geo).replace('__SINAIS__', () => sinais).replace('__ATORES__', () => atores).replace('__SISTEMAS__', () => sistemas).replace('__SITE__', () => site).replace('__RADAR__', () => radar).replace('__I18N__', () => i18n).replace('__GLOBAL__', () => globalLocal).replace('__OPORT__', () => oport);
// Política de segurança de conteúdo: só correm os scripts e as folhas de estilo desta página, identificados pelo seu hash
// (os atributos style="…" gerados pela página precisam de style-src-attr 'unsafe-inline'); nada é carregado de terceiros
{
  const hashes = m => [...html.matchAll(new RegExp('<' + m + '>([\\s\\S]*?)</' + m + '>', 'g'))].map(x => `'sha256-${createHash('sha256').update(x[1].replace(/\r\n/g, '\n')).digest('base64')}'`).join(' ');
  const csp = `default-src 'none'; script-src ${hashes('script')}; style-src 'unsafe-inline'; style-src-elem ${hashes('style')}; style-src-attr 'unsafe-inline'; font-src data:; img-src 'self'; base-uri 'none'; form-action 'none'`;
  html = html.replace('__CSP__', () => csp);
}
writeFileSync('dist/index.html', html);
// Contacto de segurança (RFC 9116). Renovar a validade antes da data indicada
mkdirSync('dist/.well-known', {recursive: true});
writeFileSync('dist/.well-known/security.txt', `Contact: mailto:${JSON.parse(site).contacto}
Expires: 2027-12-23T00:00:00.000Z
Preferred-Languages: pt, en, fr, es
Canonical: https://labpalop.org/.well-known/security.txt
`);
// Domínio próprio. O Pages publica por workflow e lê o domínio das definições do repositório; o ficheiro fica como registo
writeFileSync('dist/CNAME', 'labpalop.org\n');
console.log('dist/index.html gerado');
