import {readFileSync,writeFileSync} from 'fs';
import {feature} from 'topojson-client';
import {geoMercator,geoPath} from 'd3-geo';
const af=[12,24,72,108,120,132,140,148,174,178,180,204,226,231,232,262,266,270,288,324,384,404,426,430,434,450,454,466,478,480,504,508,516,562,566,624,646,678,686,690,694,706,710,716,728,729,732,748,768,788,800,818,834,854,894];
const palop=[24,132,624,508,678,226];
const load=f=>{const t=JSON.parse(readFileSync('node_modules/world-atlas/'+f));return feature(t,t.objects.countries).features};
const f50=load('countries-50m.json'),f110=load('countries-110m.json');
const all50=f50.filter(f=>af.includes(+f.id));
const W=720,H=780;
const proj=geoMercator().fitExtent([[16,16],[W-16,H-16]],{type:'FeatureCollection',features:all50});
const p=geoPath(proj);
const out=[];
for(const id of af){
  const src=palop.includes(id)?f50:f110;
  let f=src.find(x=>+x.id===id)||f50.find(x=>+x.id===id);
  if(!f) continue;
  const dp=palop.includes(id)?1:0;
  const re=dp?/(\d+\.\d)\d+/g:/(\d+)\.\d+/g;
  out.push({id,n:f.properties.name,d:p(f).replace(re,'$1'),c:p.centroid(f).map(v=>Math.round(v)),b:p.bounds(f).flat().map(v=>Math.round(v))});
}
writeFileSync('data/africa-geo.json',JSON.stringify(out));
console.log(out.length,JSON.stringify(out).length, out.filter(o=>palop.includes(o.id)).map(o=>o.n+' '+o.c+' '+o.b));
