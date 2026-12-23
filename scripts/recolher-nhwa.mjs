// Força de trabalho laboratorial (OMS, Global Health Observatory): compara a API pública com data/sistemas.json → forca_trabalho_lab.
// node scripts/recolher-nhwa.mjs            mostra só as diferenças (verificação de janeiro e julho)
// node scripts/recolher-nhwa.mjs --gravar   substitui o bloco, para os seis países em conjunto (só depois de a autora aprovar)
import {readFileSync, writeFileSync} from 'fs';

const F = 'data/sistemas.json';
const ISO = {AGO: 'angola', CPV: 'cabo-verde', GNB: 'guine-bissau', GNQ: 'guine-equatorial', MOZ: 'mocambique', STP: 'sao-tome'};
const API = 'https://ghoapi.azureedge.net/api/';
const PAG = 'https://www.who.int/data/gho/data/indicators/indicator-details/GHO/';
const IND = {
  tecnicos: {codigo: 'HWF_0020', url: PAG + 'medical-and-pathology-laboratory-technicians-(number)'},
  cientistas: {codigo: 'HWF_0019', url: PAG + 'medical-and-pathology-laboratory-scientists-(number)'},
  anatomia_patologica: {codigo: 'NCD_CCS_path_lab', url: API + 'NCD_CCS_path_lab', fonte: 'OMS, Global Health Observatory (NCD Country Capacity Survey, 2021)'}
};
const RESP = {Yes: 'sim', No: 'nao', 'No response': 'sem_resposta'};
const buscar = async (caminho, filtro) => {
  const r = await fetch(API + caminho + '?$filter=' + encodeURIComponent(filtro));
  if (!r.ok) throw new Error(caminho + ': ' + r.status);
  return (await r.json()).value;
};

const paises = Object.fromEntries(Object.values(ISO).map(k => [k, {tecnicos: [], cientistas: [], anatomia_patologica: null}]));
const indicadores = {};
let edicao = '', atualizado = '';
for (const [nome, i] of Object.entries(IND)) {
  const [meta] = await buscar('Indicator', `IndicatorCode eq '${i.codigo}'`);
  const L = await buscar(i.codigo, `SpatialDim in (${Object.keys(ISO).map(x => `'${x}'`).join(',')})`);
  indicadores[nome] = {codigo: i.codigo, nome_oms: meta.IndicatorName.replace(/\s+/g, ' ').trim(), url: i.url, api: API + i.codigo, ...(i.fonte ? {fonte: i.fonte} : {})};
  for (const r of L.sort((a, b) => a.TimeDim - b.TimeDim)) {
    const p = paises[ISO[r.SpatialDim]];
    if (nome === 'anatomia_patologica') {
      if (!RESP[r.Value]) throw new Error('resposta desconhecida: ' + r.Value);
      p[nome] = {ano: r.TimeDim, resposta: RESP[r.Value]};
    } else {
      if (!Number.isFinite(r.NumericValue)) throw new Error(`${i.codigo} ${r.SpatialDim} ${r.TimeDim}: valor não numérico`);
      p[nome].push({ano: r.TimeDim, valor: r.NumericValue});
      edicao = r.Comments.split(';')[0].trim();
      if (r.Date.slice(0, 10) > atualizado) atualizado = r.Date.slice(0, 10);
    }
  }
}
const novo = {fonte: 'OMS, Global Health Observatory (National Health Workforce Accounts, NHWA)', edicao, atualizado, recolhido: new Date().toISOString().slice(0, 10), indicadores, paises};

const txt = readFileSync(F, 'utf8'), atual = JSON.parse(txt).forca_trabalho_lab;
const plano = b => b ? Object.entries(b.paises).flatMap(([k, p]) => [
  ...['tecnicos', 'cientistas'].flatMap(s => p[s].map(x => `${k} · ${s} · ${x.ano}: ${x.valor}`)),
  `${k} · anatomia patológica · ${p.anatomia_patologica?.ano}: ${p.anatomia_patologica?.resposta}`]).concat('edição: ' + b.edicao) : [];
const A = plano(atual), N = plano(novo);
for (const x of A.filter(x => !N.includes(x))) console.log('- ' + x);
for (const x of N.filter(x => !A.includes(x))) console.log('+ ' + x);
console.log(A.join() === N.join() ? 'Sem alterações na OMS.' : 'Há diferenças entre o site e a OMS.');

if (process.argv.includes('--gravar')) {
  // Bloco no fim do ficheiro, em texto, para não mexer na formatação do resto
  const bloco = JSON.stringify(novo, null, 1).replace(/\{\s+"ano": (\d+),\s+"(valor|resposta)": ([^\s}]+)\s+\}/g, '{"ano": $1, "$2": $3}').split('\n').join('\n ');
  const base = txt.replace(/,\s*"forca_trabalho_lab": [\s\S]*$/, '\n}').replace(/\s*\}\s*$/, '');
  const fim = `${base},\n "forca_trabalho_lab": ${bloco}\n}\n`;
  JSON.parse(fim);
  writeFileSync(F, fim);
  console.log('Gravado em ' + F);
}
