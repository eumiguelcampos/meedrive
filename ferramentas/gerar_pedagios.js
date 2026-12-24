// Gera app/web/pedagios.js: praças do OpenStreetMap com a tarifa conferida nas tabelas oficiais da ANTT.
// uso: node ferramentas/gerar_pedagios.js [osm.json]
const fs = require('fs'), path = require('path');
const { Pedagio } = require('../app/web/pedagio.js');
const UF = 'RJ', hoje = new Date().toISOString().slice(0, 10);
const ANTT = 'https://www.gov.br/antt/pt-br/assuntos/rodovias/concessionarias/lista-de-concessoes/';
const CSV = 'https://dados.antt.gov.br/dataset/a7e1e12d-f8e8-40cd-bc1f-57973a4a4a6d/resource/9aa29243-c54c-4084-bc3d-c44a75c9bd7e/download/dados-dos-praas-de-pedgio.csv';
const TABELAS = {
  'AUTOPISTA FLUMINENSE': ['autopista-fluminense/tarifas-de-pedagio', n => 1],
  'ECOVIAS PONTE': ['ecoponte/tarifas-de-pedagio', n => 1],
  'ECOVIAS RIO MINAS': ['ecoriominas/revisoes-e-reajustes/tarifas-de-pedagios', n => +(n.match(/^P0?(\d+)/) || [])[1]],
  'RIOSP': ['ccr-rio-sp/tarifas-de-pedagio', n => /Itatiaia/.test(n) ? 7 : /Paraty/.test(n) ? 8 : /Mangaratiba/.test(n) ? 9 : /Itagua/.test(n) ? 10 : 0]
};
const baixar = async (url, o) => { const r = await fetch(url, Object.assign({ headers: { 'User-Agent': /overpass/.test(url) ? 'meeDrive-build' : 'Mozilla/5.0 meeDrive-build' } }, o)); if (!r.ok) throw new Error(r.status + ' ' + url); return r; };

/** linha "Automóvel" da tabela da concessão -> {colunas: número da praça, semana: [], fds: {}} */
async function tabela(caminho) {
  const h = await (await baixar(ANTT + caminho)).text();
  const corpo = h.slice(h.indexOf('id="content-core"'));
  const linhas = corpo.split(/<\/tr>/i).map(l => l.split(/<\/t[dh]>/i).map(c => c.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\s+/g, ' ').trim()));
  const carro = linhas.find(l => l.some(c => /^Autom.vel, caminhonete e furg.o$/i.test(c)));
  const cabeca = linhas.find(l => l.filter(c => /^(Pra.a \d+|P\d+)$/i.test(c)).length);
  if (!carro || !cabeca) return null;
  const nomes = cabeca.filter(c => /^(Pra.a \d+|P\d+( FDS)?)$/i.test(c)), valores = carro.filter(c => /^\d+,\d\d$/.test(c));
  const v = {};
  nomes.forEach((n, k) => { if (valores[k]) v[n.replace(/\D+(\d+)/, '$1').trim()] = +valores[k].replace(',', '.'); });
  return v;
}

(async () => {
  const osm = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : await (await baixar('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data:
    `[out:json][timeout:120];area["ISO3166-2"="BR-${UF}"]->.a;(node["barrier"="toll_booth"](area.a);node["highway"="toll_gantry"](area.a););out meta;way(bn)["highway"];out body geom;` }) })).json();
  const lista = Pedagio.converter(osm.elements);
  const csv = new TextDecoder('latin1').decode(await (await baixar(CSV)).arrayBuffer()).split(/\r?\n/).map(l => l.split(';'))
    .filter(c => c[4] === UF && c[9] === 'Ativo').map(c => ({ conc: c[0], nome: c[1], br: c[3], p: [+c[12], +c[11]] }));
  const tabelas = {};
  for (const conc of Object.keys(TABELAS)) { try { tabelas[conc] = await tabela(TABELAS[conc][0]); } catch (e) { console.log('tabela falhou', conc, e.message); } }
  let oficiais = 0, mudou = [];
  lista.forEach(x => {
    // casa por rodovia e posição; a concessionária do OSM precisa ser compatível
    const c = csv.filter(c => TABELAS[c.conc] && Pedagio.metros(x.p, c.p) < 2000 && (!x.via.startsWith('BR-') || x.via === c.br || x.via === 'BR-465'))
      .sort((a, b) => Pedagio.metros(x.p, a.p) - Pedagio.metros(x.p, b.p))[0];
    if (!c || !tabelas[c.conc]) return;
    const n = TABELAS[c.conc][1](c.nome), t = tabelas[c.conc];
    // tabela de valor único (Fluminense, Ponte): todas as colunas iguais
    const unico = new Set(Object.values(t)).size === 1 ? Object.values(t)[0] : undefined;
    const semana = unico !== undefined ? unico : t[n];
    if (!n || semana === undefined) return;
    const fds = x.ff && x.tarifa.carro ? x.tarifa.carro[1] : semana;      // fim de semana do free flow: coluna própria
    if (x.tarifa.carro && x.tarifa.carro[0] !== semana) mudou.push(`${c.nome}: OSM ${x.tarifa.carro[0]} -> ANTT ${semana}`);
    x.tarifa = Object.assign({}, x.tarifa, { carro: [semana, fds], eixo: [semana, fds] });
    x.nome = x.nome || (x.ff ? '' : 'Praça ') + c.nome; x.via = x.via || c.br; x.fonte = 'ANTT'; x.data = hoje; oficiais++;
  });
  lista.forEach(x => { x.p = x.p.map(v => +v.toFixed(6)); x.nome = x.nome || (x.ff ? 'Free flow' : 'Pedágio') + (x.via ? ' ' + x.via : ''); });
  fs.writeFileSync(path.join(__dirname, '../app/web/pedagios.js'), 'window.PEDAGIOS_BASE=' + JSON.stringify({ uf: UF, data: hoje, pracas: lista }) + ';\n');
  const sem = lista.filter(x => !x.tarifa.carro);
  console.log('praças (por sentido):', lista.length, '| free flow:', lista.filter(x => x.ff).length, '| preço ANTT:', oficiais, '| preço OSM:', lista.filter(x => x.tarifa.carro && x.fonte !== 'ANTT').length, '| sem preço:', sem.length);
  sem.forEach(x => console.log('  sem preço:', x.nome, x.p[1], x.p[0], x.rumo));
  console.log('ANTT diferente do OSM:', [...new Set(mudou)].join('; ') || 'nenhum');
  console.log('praças do cadastro da ANTT sem ponto no OSM:', csv.filter(c => !lista.some(x => Pedagio.metros(x.p, c.p) < 2000)).map(c => c.conc + ' ' + c.nome).join('; ') || 'nenhuma');
})();
