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
const geo = readFileSync('data/africa-geo.json', 'utf8');
for (const m of ['__DADOS__', '__GEO__', '__SINAIS__', '__ATORES__', '__SISTEMAS__', '__SITE__', '__RADAR__', '__I18N__', '__GLOBAL__'])
  if (!t.includes(m)) throw new Error(`Marcador ${m} em falta em src/template.html`);
mkdirSync('dist', {recursive: true});
// Funções de substituição: evitam que "$" nos dados seja interpretado por String.replace
writeFileSync('dist/index.html', t.replace('__DADOS__', () => dados).replace('__GEO__', () => geo).replace('__SINAIS__', () => sinais).replace('__ATORES__', () => atores).replace('__SISTEMAS__', () => sistemas).replace('__SITE__', () => site).replace('__RADAR__', () => radar).replace('__I18N__', () => i18n).replace('__GLOBAL__', () => globalLocal));
console.log('dist/index.html gerado');
