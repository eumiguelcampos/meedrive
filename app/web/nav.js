/* Navegação, com base na da launcher mee 3008: mapa OpenFreeMap (MapLibre), rota Valhalla, locais do OpenStreetMap.
   Aqui a busca usa o Photon, que permite sugerir enquanto se digita. Servidores públicos e gratuitos, com limite de uso. */
'use strict';
const Nav = (() => {
  const BUSCA = 'https://photon.komoot.io/api/', ROTAS = 'https://valhalla1.openstreetmap.de/', OVER = 'https://overpass-api.de/api/interpreter';
  let mapa, seta, eu = null, destino = null, opcoes = [], sel = 0, rota = null, parada = null, marcos = [];
  let q = '', sugeridos = [], categoria = null, achados = [], editando = null, salvando = null, opc = false;
  let aviso = '', limite = 0, consultado = 0, onde = null, radares = [], pistas = [], seguindo = true, pedidoRota = 0, pedidoBusca = 0, espera = 0;
  let lugares = ler('meedrive.lugares', [{ id: 'casa', nome: 'Casa', var: [] }, { id: 'trab', nome: 'Trabalho', var: [] }]);
  const salvar = () => gravar('meedrive.lugares', lugares);
  let recentes = ler('meedrive.recentes', []);
  function lembrar(d) {
    if (lugares.some(l => l.id === d.id)) return;          // favorito já aparece na lista
    recentes = [{ nome: d.nome, lat: d.lat, lon: d.lon }].concat(recentes.filter(r => r.nome !== d.nome)).slice(0, 8);
    gravar('meedrive.recentes', recentes);
  }

  // ---------- perfil de cada veículo ----------
  function custo() {
    const p = s.pref[s.v], o = {};
    let costing = 'auto';
    if (s.v === 'carro') { if (p['Evitar pedágio']) o.use_tolls = 0; if (p['Evitar balsa']) o.use_ferry = 0; }
    if (s.v === 'moto') { costing = 'motorcycle'; if (p['Evitar rodovia']) o.use_highways = 0; if (p['Evitar terra']) o.use_trails = 0; }
    if (motor() && s.modo === 'Mais curta') o.shortest = true;
    if (s.v === 'carro' && s.modo === 'Equilibrada') o.use_highways = .5;
    if (s.v === 'bicicleta' || s.v === 'patinete') {
      costing = 'bicycle';
      o.use_roads = p['Preferir ciclovia'] ? .35 : .6;
      o.use_hills = p['Evitar subida'] ? .3 : .6;
      if (s.v === 'patinete') { o.cycling_speed = 20; o.bicycle_type = 'City'; }
      if (s.modo === 'Mais curta') o.shortest = true;
    }
    if (s.v === 'a pé') { costing = 'pedestrian'; if (p['Evitar escada']) o.step_penalty = 600; if (p.Atalhos) o.walkway_factor = .8; }
    return { costing, costing_options: { [costing]: o }, directions_options: { language: 'pt-BR', units: 'kilometers' } };
  }

  // ---------- contas ----------
  const metros = (a, b) => { const k = Math.PI / 180, x = (b[0] - a[0]) * k * Math.cos((a[1] + b[1]) / 2 * k), y = (b[1] - a[1]) * k; return Math.sqrt(x * x + y * y) * 6371000; };
  const azimute = (a, b) => Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI;
  const difere = (a, b) => Math.abs((a - b + 540) % 360 - 180);
  function noTrecho(p, a, b) {
    const k = Math.cos(p[1] * Math.PI / 180), ax = (a[0] - p[0]) * k, ay = a[1] - p[1], dx = (b[0] - a[0]) * k, dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    return { d: Math.hypot(ax + t * dx, ay + t * dy) * 111195, t };
  }
  const medir = p => { const a = [0]; for (let k = 1; k < p.length; k++) a.push(a[k - 1] + metros(p[k - 1], p[k])); return a; };
  const dist = m => m < 950 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' km';
  const minutos = t => { const m = Math.max(1, Math.round(t / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + m % 60; };
  const simples = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

  // ---------- servidor de rotas ----------
  function decodificar(t) {
    const pontos = []; let k = 0, lat = 0, lon = 0;
    const num = () => { let r = 0, d = 0, c; do { c = t.charCodeAt(k++) - 63; r |= (c & 31) << d; d += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (k < t.length) { lat += num(); lon += num(); pontos.push([lon / 1e6, lat / 1e6]); }
    return pontos;
  }
  async function valhalla(acao, pedido) {
    const r = await fetch(ROTAS + acao + '?json=' + encodeURIComponent(JSON.stringify(pedido)));
    return r.json();
  }
  function via(manobras) {
    const soma = {};
    manobras.forEach(m => (m.street_names || []).slice(0, 1).forEach(n => soma[n] = (soma[n] || 0) + (m.length || 0)));
    const t = Object.entries(soma).sort((a, b) => b[1] - a[1]);
    return t.length ? { nome: 'via ' + t[0][0], principal: t[0][0] } : { nome: 'Rota', principal: '' };
  }
  function montar(trip) {
    let pontos = [], manobras = [];
    trip.legs.forEach(perna => {
      const inicio = pontos.length;
      pontos = pontos.concat(decodificar(perna.shape));
      manobras = manobras.concat(perna.maneuvers.map(m => Object.assign({}, m, { begin_shape_index: m.begin_shape_index + inicio, end_shape_index: m.end_shape_index + inicio })));
    });
    return Object.assign({ pontos, manobras, tempo: trip.summary.time, metros: trip.summary.length * 1000 }, via(manobras));
  }
  function junto(a, b) {
    const alvo = b.filter((x, k) => !(k % 3) || k === b.length - 1);
    let n = 0, total = 0;
    for (let k = 0; k < a.length; k += Math.max(1, a.length / 60 | 0)) {
      total++;
      for (let j = 1; j < alvo.length; j++) if (noTrecho(a[k], alvo[j - 1], alvo[j]).d < 120) { n++; break; }
    }
    return total ? n / total : 0;
  }
  function bloqueio(r) {
    const achado = [];
    r.manobras.forEach(m => {
      if ((m.street_names || [])[0] !== r.principal) return;
      [.25, .5, .75].forEach(f => { const p = r.pontos[m.begin_shape_index + Math.round((m.end_shape_index - m.begin_shape_index) * f)]; if (p) achado.push({ lon: p[0], lat: p[1] }); });
    });
    return achado.slice(0, 12);
  }
  /** até três caminhos por corredores diferentes */
  async function caminhos(de, para, meio) {
    const base = Object.assign({ locations: [de].concat(meio ? [{ lat: meio.lat, lon: meio.lon }] : [], [{ lat: para.lat, lon: para.lon }]) }, custo());
    const lista = [];
    const juntar = r => {
      if (!r.trip) return;
      [r.trip].concat((r.alternates || []).map(a => a.trip)).forEach(trip => {
        const c = montar(trip);
        if (lista.length < 3 && (!lista.length || c.tempo < lista[0].tempo * 1.8) && lista.every(o => junto(c.pontos, o.pontos) < .65)) lista.push(c);
      });
    };
    juntar(await valhalla('route', meio ? base : Object.assign({ alternates: 2 }, base)));
    let fora = [];
    for (let k = 0; !meio && lista.length && lista.length < 3 && k < 2; k++) {
      fora = fora.concat(bloqueio(lista[Math.min(k, lista.length - 1)])).slice(0, 40);
      try { juntar(await valhalla('route', Object.assign({ exclude_locations: fora }, base))); } catch (e) { break; }
    }
    if (s.v === 'patinete' && lista.length) {
      try {
        const r = await valhalla('route', Object.assign({}, base, { costing: 'pedestrian', costing_options: { pedestrian: { step_penalty: 900 } } }));
        const a = r.trip && montar(r.trip);
        if (a && a.metros < Math.min.apply(null, lista.map(x => x.metros)) * .8) {
          a.tempo = a.metros / (12 / 3.6);          // parte empurrando: média menor que a do patinete
          a.nome = 'Atalho, empurrar na contramão';
          lista.splice(2);
          lista.unshift(a);               // é o que já vem escolhido
        }
      } catch (e) { /* fica sem o atalho */ }
    }
    return lista;
  }
  const partida = () => { const de = { lat: eu.lat, lon: eu.lon }; if (eu.rumo !== undefined && eu.vel > 8) de.heading = Math.round(eu.rumo); return de; };

  // ---------- mapa ----------
  const corDestaque = () => CORES[s.cor][0];
  const corRota = () => ['case', ['get', 'sel'], corDestaque(), '#777c85'];
  const rua = (id, classes, cor, fina, larga) => ({ id, type: 'line', source: 'osm', 'source-layer': 'transportation',
    filter: ['match', ['get', 'class'], classes, true, false], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': cor, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, fina, 17, larga] } });
  const desenhoRotas = () => ({ type: 'FeatureCollection', features: (rota ? [{ p: rota.pontos, sel: true }] : opcoes.map((o, k) => ({ p: o.pontos, sel: k === sel })))
    .sort((a, b) => a.sel - b.sel).map(o => ({ type: 'Feature', properties: { sel: o.sel }, geometry: { type: 'LineString', coordinates: o.p } })) });
  let noMapa = false, radarEm = null, radarQuando = 0;
  function abrir() {
    noMapa = true;
    if (mapa) return setTimeout(() => { mapa.resize(); pintar(); }, 30);
    if (document.querySelector('script[data-mapa]')) return;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'lib/maplibre-gl.css';
    const js = document.createElement('script'); js.src = 'lib/maplibre-gl.js'; js.dataset.mapa = '1';
    js.onload = () => {
      try {
        mapa = new maplibregl.Map({ container: 'mapa', attributionControl: false, pitch: 45, zoom: eu ? 16 : 3, center: eu ? [eu.lon, eu.lat] : [-51, -14],
          style: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
            sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, rota: { type: 'geojson', data: desenhoRotas() } },
            layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#17191d' } },
              { id: 'agua', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': '#1d2c38' } },
              rua('locais', ['minor', 'service', 'path'], '#353a42', 1, 10), rua('medias', ['secondary', 'tertiary'], '#474d57', 1.5, 14),
              rua('principais', ['motorway', 'trunk', 'primary'], '#5a606b', 2.5, 19),
              { id: 'rota', type: 'line', source: 'rota', layout: { 'line-cap': 'round', 'line-join': 'round' },
                paint: { 'line-color': corRota(), 'line-width': ['case', ['get', 'sel'], 11, 7] } },
              { id: 'nomes', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 13,
                layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 14 },
                paint: { 'text-color': '#c2c7cf', 'text-halo-color': '#17191d', 'text-halo-width': 1.5 } }] } });
      } catch (e) { aviso = 'O mapa não abriu'; console.error(e.message); return; }
      mapa.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-left');
      const el = document.createElement('div');
      el.innerHTML = '<svg viewBox="0 0 40 44" style="width:40px;height:44px"><path d="M20 2l18 40-18-9-18 9z" style="fill:#fff;stroke:#000"/></svg>';
      seta = new maplibregl.Marker({ element: el, rotationAlignment: 'map' }).setLngLat(mapa.getCenter()).addTo(mapa);
      mapa.on('load', () => { pintar(); acompanhar(); });
      // qualquer gesto da pessoa (arrastar, pinça, girar) solta o mapa e mostra o botão de centralizar
      const soltar = e => { if (e.originalEvent && seguindo) { seguindo = false; desenha(); } };
      ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'].forEach(n => mapa.on(n, soltar));
    };
    document.head.append(css, js);
  }
  const MIRA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';
  function acompanhar() {
    if (!mapa || !eu || !seta) return;
    seta.setLngLat([eu.lon, eu.lat]).setRotation(eu.rumo || 0);
    if (seguindo && s.tela === 'nav') mapa.easeTo({ center: [eu.lon, eu.lat], bearing: eu.rumo === undefined ? mapa.getBearing() : eu.rumo,
      zoom: Math.max(mapa.getZoom(), 16), offset: [0, window.innerHeight < 560 ? 25 : 60], duration: 900, easing: t => t });
  }
  function pintar() {
    if (!mapa || !window.maplibregl) return;
    if (mapa.getSource('rota')) mapa.getSource('rota').setData(desenhoRotas());
    marcos.forEach(m => m.remove());
    const ponto = (p, cor) => new maplibregl.Marker({ color: cor, scale: .8 }).setLngLat([p.lon, p.lat]).addTo(mapa);
    marcos = [];
    if (destino && destino.lat) marcos.push(ponto(destino, '#ffffff'));
    if (parada) marcos.push(ponto(parada, corDestaque()));
    const v = rota && rota.variacao;
    if (v) (v.paradas || []).forEach(p => marcos.push(ponto(p, '#ffb06a')));
  }

  // ---------- escolher destino ----------
  async function abrirDestino(d) {
    lembrar(d);
    destino = d; rota = null; parada = null; opcoes = []; sel = 0; categoria = null; q = ''; sugeridos = [];
    const pedido = ++pedidoRota;
    if (!eu) { aviso = 'Esperando o GPS'; return ir('rotas'); }
    aviso = 'Calculando…'; ir('rotas');
    const aprendidas = (d.var || []).filter(v => v.v === s.v && metros([eu.lon, eu.lat], v.pontos[0]) < 3000)
      .map(v => Object.assign({}, v, { variacao: v, aprendida: true }));
    try {
      const novas = await caminhos(partida(), d);
      if (pedido !== pedidoRota) return;
      opcoes = novas.slice(0, 3 - Math.min(aprendidas.length, 1)).concat(aprendidas);
      sel = Math.max(0, opcoes.findIndex(o => o.variacao && o.variacao.fixa));
      aviso = opcoes.length ? '' : 'Sem caminho';
    } catch (e) { if (pedido !== pedidoRota) return; opcoes = aprendidas; aviso = 'Sem internet'; }
    pintar(); desenha();
  }
  function comecar() {
    const o = opcoes[sel];
    if (!o) return;
    rota = Object.assign({}, o, { destino, acumulado: medir(o.pontos), i: 0, fora: 0, calculada: Date.now(), ditas: {}, avisados: {} });
    seguindo = true; radares = []; pistas = [];
    buscarVia(rota);
    falar('Vamos. ' + (o.nome.indexOf('Atalho') === 0 ? 'Na contramão, desça e empurre. ' : '') + (o.manobras[0] ? o.manobras[0].instruction : ''));
    ir('nav');
  }
  function encerrar() { pedidoRota++; rota = null; destino = null; parada = null; opcoes = []; radares = []; pistas = []; radarEm = null; pintar(); ir(noMapa ? 'nav' : 'inicio'); }
  /** fora do caminho: recalcula; numa rota aprendida, leva de volta ao trajeto gravado */
  async function refazer() {
    const r = rota;
    try {
      if (r.aprendida) {
        const g = r.variacao.pontos, p = [eu.lon, eu.lat];
        let perto = 0, menor = 1e12;
        g.forEach((x, k) => { const d = metros(p, x); if (d < menor) { menor = d; perto = k; } });
        const acum = medir(g);
        let alvo = perto;
        while (alvo < g.length - 1 && acum[alvo] - acum[perto] < 400) alvo++;
        const volta = montar((await valhalla('route', Object.assign({ locations: [partida(), { lon: g[alvo][0], lat: g[alvo][1] }] }, custo()))).trip);
        if (rota !== r) return;
        r.pontos = volta.pontos.concat(g.slice(alvo));
        r.manobras = volta.manobras.filter(m => m.type < 4 || m.type > 6).concat(r.variacao.manobras
          .filter(m => m.begin_shape_index >= alvo).map(m => Object.assign({}, m, { begin_shape_index: m.begin_shape_index - alvo + volta.pontos.length })));
      } else {
        const nova = (await caminhos(partida(), r.destino, parada))[0];
        if (rota !== r || !nova) return;
        Object.assign(r, nova);
      }
      Object.assign(r, { acumulado: medir(r.pontos), i: 0, ditas: {} });
      pintar(); buscarVia(r); falar('Rota recalculada');
    } catch (e) { aviso = 'Sem internet'; }
  }

  // ---------- radares e faixas do caminho (OpenStreetMap) ----------
  async function overpass(consulta) {
    const r = await fetch(OVER, { method: 'POST', body: new URLSearchParams({ data: consulta }) });
    return (await r.json()).elements;
  }
  async function buscarVia(r) {
    if (!motor()) return;
    const passo = Math.max(1, Math.ceil(r.pontos.length / 100));
    const linha = r.pontos.filter((x, k) => !(k % passo) || k === r.pontos.length - 1).map(p => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(',');
    try {
      const e = await overpass(`[out:json][timeout:25];(node[highway=speed_camera](around:40,${linha});way[highway]["turn:lanes"](around:15,${linha});way[highway]["turn:lanes:forward"](around:15,${linha}););out tags geom;`);
      if (rota !== r) return;
      radares = e.filter(x => x.type === 'node').map(x => ({ p: [x.lon, x.lat], limite: parseInt((x.tags || {}).maxspeed, 10) || 0 }));
      pistas = e.filter(x => x.type === 'way' && x.geometry);
    } catch (erro) { /* sem radares e faixas desta vez */ }
  }
  /** faixas da via que chega à manobra, no sentido da rota */
  function faixasAte(k) {
    const P = rota.pontos;
    if (k < 1) return null;
    let j = k - 1;
    while (j > 0 && rota.acumulado[k] - rota.acumulado[j] < 40) j--;
    const p = P[j], rumo = azimute(P[j], P[Math.min(j + 1, k)]);
    for (const w of pistas) {
      const g = w.geometry, t = w.tags;
      for (let n = 1; n < g.length; n++) {
        const a = [g[n - 1].lon, g[n - 1].lat], b = [g[n].lon, g[n].lat];
        if (noTrecho(p, a, b).d > 15) continue;
        const d = difere(azimute(a, b), rumo);
        const v = d < 40 ? t['turn:lanes:forward'] || t['turn:lanes'] : d > 140 && t.oneway !== 'yes' ? t['turn:lanes:backward'] : null;
        if (v) return v.split('|');
      }
    }
    return null;
  }
  const GLIFO = { left: '↰', slight_left: '↖', sharp_left: '↰', through: '↑', right: '↱', slight_right: '↗', sharp_right: '↱', reverse: '↶' };
  function faixas(k, tipo) {
    const f = faixasAte(k);
    if (!f) return '';
    const lado = tipo >= 9 && tipo <= 12 || tipo === 18 || tipo === 20 || tipo === 23 ? 'right' : tipo >= 13 && tipo <= 16 || tipo === 19 || tipo === 21 || tipo === 24 ? 'left' : 'through';
    return '<div class="faixas">' + f.map(x => {
      const d = x.split(';').map(y => y || 'through').map(y => y === 'none' ? 'through' : y);
      const ok = d.find(y => y.indexOf(lado) >= 0);
      return `<b class="${ok ? 'ok' : ''}">${GLIFO[ok || d[0]] || '↑'}</b>`;
    }).join('') + '</div>';
  }
  function radarAFrente() {
    if (!eu) return null;
    let perto = null;
    radares.forEach(r => {
      const d = metros([eu.lon, eu.lat], r.p);
      const fora = eu.rumo === undefined ? 0 : difere(azimute([eu.lon, eu.lat], r.p), eu.rumo);
      if (d < 800 && fora < 60 && (!perto || d < perto.d)) perto = { d, r };
    });
    return perto;
  }

  /** sem rota: radares ao redor, renovados a cada 700 m */
  async function radaresPerto() {
    const p = [eu.lon, eu.lat];
    if (!motor() || Date.now() - radarQuando < 15000 || (radarEm && metros(p, radarEm) < 700)) return;
    radarQuando = Date.now();
    try {
      const e = await overpass(`[out:json][timeout:20];node[highway=speed_camera](around:1500,${eu.lat.toFixed(5)},${eu.lon.toFixed(5)});out;`);
      if (rota) return;
      radarEm = p;
      radares = e.map(x => ({ p: [x.lon, x.lat], limite: parseInt((x.tags || {}).maxspeed, 10) || 0 }));
    } catch (erro) { /* tenta de novo depois */ }
  }
  function avisarRadar() {
    const radar = radarAFrente();
    if (radar && radar.d < 450 && !radar.r.dito) { radar.r.dito = true; falar('Radar à frente' + (radar.r.limite ? ', limite ' + radar.r.limite : '')); }
  }

  // ---------- categorias: ordenadas pelo desvio ----------
  const CATS = { Postos: ['posto', 'amenity=fuel'], Eletropostos: ['raio', 'amenity=charging_station'], Comida: ['comida', 'amenity~"restaurant|fast_food"'], Estacionar: ['p', 'amenity=parking'] };
  async function procurar(cat) {
    categoria = cat; achados = []; q = ''; sugeridos = [];
    if (!eu) { aviso = 'Esperando o GPS'; return ir('destinos'); }
    aviso = 'Buscando…'; ir('destinos');
    const para = rota ? rota.destino : null;
    const caminho = rota ? rota.pontos.slice(rota.i) : [];
    const centros = caminho.length ? [0, .2, .4, .6, .85].map(f => caminho[Math.round((caminho.length - 1) * f)]) : [[eu.lon, eu.lat]];
    const filtro = centros.map(c => `nwr[${CATS[cat][1]}](around:${caminho.length ? 900 : 4000},${c[1].toFixed(5)},${c[0].toFixed(5)});`).join('');
    try {
      let itens = (await overpass(`[out:json][timeout:20];(${filtro});out center 60;`))
        .map(x => ({ nome: (x.tags && (x.tags.name || x.tags.brand || x.tags.operator)) || cat, lat: x.lat || (x.center && x.center.lat), lon: x.lon || (x.center && x.center.lon) }))
        .filter(x => x.lat).sort((a, b) => metros([eu.lon, eu.lat], [a.lon, a.lat]) - metros([eu.lon, eu.lat], [b.lon, b.lat])).slice(0, 10);
      if (itens.length) {
        const locais = itens.map(x => ({ lat: x.lat, lon: x.lon })), fim = para ? [{ lat: para.lat, lon: para.lon }] : [];
        const t = (await valhalla('sources_to_targets', Object.assign({ sources: [{ lat: eu.lat, lon: eu.lon }].concat(locais), targets: locais.concat(fim) }, custo()))).sources_to_targets;
        const tempo = (a, c) => t[a] && t[a][c] && t[a][c].time != null ? t[a][c].time : Infinity, n = locais.length;
        itens.forEach((x, k) => x.desvio = para ? tempo(0, k) + tempo(k + 1, n) - tempo(0, n) : tempo(0, k));
        itens = itens.filter(x => isFinite(x.desvio)).sort((a, b) => a.desvio - b.desvio).slice(0, 6);
      }
      if (categoria !== cat) return;
      achados = itens.map(x => Object.assign(x, { comDestino: !!para }));
      aviso = achados.length ? '' : 'Nada por perto';
    } catch (e) { aviso = 'A busca não respondeu'; }
    desenha();
  }
  async function escolherLocal(x) {
    categoria = null;
    if (!rota) return abrirDestino(x);
    parada = x;
    const d = rota.destino;
    ir('nav');
    try {
      const nova = (await caminhos(partida(), d, x))[0];
      if (!nova) return;
      opcoes = [nova]; sel = 0; destino = d; comecar();
    } catch (e) { aviso = 'Sem internet'; }
  }

  // ---------- busca com sugestões ----------
  async function buscar(texto) {
    const pedido = ++pedidoBusca;
    const perto = eu ? `&lat=${eu.lat.toFixed(4)}&lon=${eu.lon.toFixed(4)}` : '';
    try {
      const r = await (await fetch(`${BUSCA}?limit=6&q=${encodeURIComponent(texto)}${perto}`)).json();
      if (pedido !== pedidoBusca) return false;
      sugeridos = r.features.map(f => {
        const p = f.properties, lon = f.geometry.coordinates[0], lat = f.geometry.coordinates[1];
        const titulo = p.name || [p.street, p.housenumber].filter(Boolean).join(', ') || p.city || 'Local';
        const det = [p.name && p.street ? [p.street, p.housenumber].filter(Boolean).join(', ') : '', p.district, p.city].filter(Boolean).join(' · ');
        return { nome: titulo, det, lat, lon };
      });
      aviso = sugeridos.length ? '' : 'Nada encontrado';
    } catch (e) { if (pedido !== pedidoBusca) return false; sugeridos = []; aviso = 'Sem internet'; }
    const caixa = $('#sug');
    if (caixa) caixa.innerHTML = lista();
    return true;
  }
  function digitou(texto) {
    q = texto; categoria = null; aviso = ''; sugeridos = []; pedidoBusca++;
    document.querySelectorAll('[data-a="opcoes"], .opc').forEach(e => e.hidden = !!q);
    clearTimeout(espera);
    if (q.trim().length >= 3) { aviso = 'Buscando…'; espera = setTimeout(() => buscar(q), 500); }
    const caixa = $('#sug');
    if (caixa) caixa.innerHTML = lista();
  }
  function usar(d) {
    if (salvando) {
      const l = lugares.find(x => x.id === salvando);
      Object.assign(l, { lat: d.lat, lon: d.lon, det: d.nome, var: [] });
      salvando = null; q = ''; sugeridos = []; salvar(); aviso = ''; return;
    }
    abrirDestino({ nome: d.nome, lat: d.lat, lon: d.lon });
  }
  function lugar(id) {
    const l = lugares.find(x => x.id === id);
    if (!l) return;
    if (l.lat) return abrirDestino(l);
    salvando = id; categoria = null; q = ''; sugeridos = []; aviso = 'Definir ' + l.nome; ir('destinos');
  }
  async function entender(texto) {
    const t = simples(texto).replace(/^(ir|vamos|me leva|leva|navegar|rota)\s+((pra|para|ate|ao|a)\s+)?((o|a)\s+)?/, '');
    const cat = /eletroposto|carregador/.test(t) ? 'Eletropostos' : /posto|gasolina/.test(t) ? 'Postos' : /comida|restaurante|lanch/.test(t) ? 'Comida' : /estaciona/.test(t) ? 'Estacionar' : null;
    if (cat) return procurar(cat);
    const l = lugares.find(x => x.lat && (t === simples(x.nome) || t.endsWith(' ' + simples(x.nome))));
    if (l) return abrirDestino(l);
    q = t; categoria = null; sugeridos = []; ir('destinos');
    if (!await buscar(t) || !sugeridos.length) return;
    if (travado()) usar(sugeridos[0]); else desenha();
  }

  // ---------- telas ----------
  const inicio = () => `<button class="card op" data-a="ir:inicio" style="justify-content:center;gap:12px">${i('casa')}Início</button>`;
  const linha = (a, titulo, det, fim) => `<button class="card rota" data-a="${a}"><span>${esc(titulo)}${det ? `<small>${esc(det)}</small>` : ''}</span>${fim || ''}</button>`;
  function lista() {
    const msg = aviso ? `<div class="msg">${esc(aviso)}</div>` : '';
    if (categoria) return msg + achados.map((x, k) => linha('local:' + k, x.nome, eu ? dist(metros([eu.lon, eu.lat], [x.lon, x.lat])) : '', `<em>${x.comDestino ? '+' : ''}${minutos(x.desvio)}</em>`)).join('');
    if (q.trim() && !travado()) return msg + sugeridos.map((d, k) => linha('sug:' + k, d.nome, [d.det, eu ? dist(metros([eu.lon, eu.lat], [d.lon, d.lat])) : ''].filter(Boolean).join(' · '))).join('');
    return msg + lugares.filter(l => !travado() || l.id === 'casa' || l.id === 'trab').map(l => {
      const icone = l.id === 'casa' ? '⌂ ' : l.id === 'trab' ? '▣ ' : '★ ';
      if (editando === l.id && !travado()) return `<div class="par"><button data-a="aqui:${l.id}">Usar este local</button><button data-a="buscarpara:${l.id}">Buscar endereço</button>${l.id === 'casa' || l.id === 'trab' ? '' : `<button data-a="excluir:${l.id}">Excluir</button>`}</div>`;
      return `<div class="fav">${linha('lugar:' + l.id, icone + l.nome, l.lat ? l.det || '' : 'definir')}${travado() ? '' : `<button class="ed" data-a="ed:${l.id}" aria-label="Editar">✎</button>`}</div>`;
    }).join('') + (travado() || !recentes.length ? '' : '<div class="sec">Recentes</div>' + recentes.map((r, k) =>
      `<div class="fav">${linha('recente:' + k, r.nome, eu ? dist(metros([eu.lon, eu.lat], [r.lon, r.lat])) : '')}<button class="ed" data-a="apagarrecente:${k}" aria-label="Apagar ${esc(r.nome)}">✕</button></div>`).join(''));
  }
  const telaDestinos = () => `<div class="tela">
    <div class="busca"><button class="redondo" data-a="voltarnav" aria-label="Voltar">${i('volta')}</button>${travado() ? '<button class="card op" data-a="digitar" style="flex:1;min-width:0">Digitar (passageiro)</button>' : `<input id="q" placeholder="Para onde?" autocomplete="off" enterkeyhint="search" value="${esc(q)}">`}<button class="mic" data-a="voz" aria-label="Falar destino">${i('mic')}</button></div>
    <div class="cats4">${Object.keys(CATS).map(c => b('cat:' + c, CATS[c][0], c, 'grande ' + (categoria === c ? 'on' : ''))).join('')}</div>
    <div class="lista" id="sug">${lista()}</div>
    ${travado() || q || categoria || rota ? '' : `<button class="card op" data-a="opcoes">Opções de rota<span>${s.modo}</span></button>`}
    ${opc && !travado() ? `<div class="opc">${['Mais rápida', 'Mais curta', 'Equilibrada'].map(m => `<button class="${s.modo === m ? 'on' : ''}" data-a="modo:${m}">${m}</button>`).join('')}</div>` : ''}
    ${inicio()}</div>`;
  function telaRotas() {
    const salvo = destino && lugares.some(l => l.id === destino.id), o = opcoes[sel];
    return `<div class="tela"><div class="topo"><button class="redondo" data-a="ir:destinos" aria-label="Voltar">${i('volta')}</button><h1>${esc(destino ? destino.nome.slice(0, 16) : 'Rotas')}</h1>${!destino || salvo || travado() ? '<span style="width:56px"></span>' : '<button class="redondo" data-a="salvar" aria-label="Salvar local">★</button>'}</div>
    ${aviso ? `<div class="msg">${esc(aviso)}</div>` : ''}<div class="lista">${opcoes.map((x, k) => `<button class="card rota ${k === sel ? 'on' : ''}" data-a="sel:${k}"><b>${minutos(x.tempo)}</b><span>${x.variacao && x.variacao.fixa ? '📌 ' : ''}${esc(x.nome)}<small class="${x.aprendida ? 'apr' : ''}">${dist(x.metros)}${x.aprendida ? ' · aprendida' : ''}</small></span></button>`).join('')}
    ${o && o.aprendida && !travado() ? `<div class="par"><button data-a="fixar">${o.variacao.fixa ? 'Desafixar' : 'Fixar'}</button><button data-a="apagar">Apagar</button></div>` : ''}</div>
    ${opcoes.length ? '<button class="cta" data-a="iniciar">Iniciar</button>' : ''}
    ${inicio()}</div>`;
  }
  const GIRO = { 9: 45, 10: 90, 11: 135, 12: 180, 13: 180, 14: -135, 15: -90, 16: -45, 18: 45, 19: -45, 20: 45, 21: -45, 23: 30, 24: -30 };
  const flecha = tipo => `<svg viewBox="0 0 24 24" style="transform:rotate(${GIRO[tipo] || 0}deg)"><path d="M12 21V4M5 11l7-7 7 7"/></svg>`;
  const resumo = () => rota && rota.prox ? `<button class="card manobra" data-a="ir:nav">${flecha(rota.prox.type)}<div><b>${dist(rota.ate)}</b><span>${esc(rota.prox.rua)}</span></div></button>` : '';
  const pintado = {};
  const por = (id, html) => { if (pintado[id] !== html) $(id).innerHTML = pintado[id] = html; };
  function painel() {
    por('#n-topo', rota && rota.prox ? `<div class="card manobra col"><div>${flecha(rota.prox.type)}<div><b>${dist(rota.ate)}</b><span>${esc(rota.prox.rua)}</span></div></div>${motor() && rota.ate < 500 ? faixas(rota.prox.indice, rota.prox.type) : ''}</div>` : '');
    const radar = radarAFrente();
    por('#n-lado', `<div class="card pil">${motor() && limite ? `<i class="limite">${limite}</i>` : ''}<div><b>${Math.round(eu ? eu.vel : 0)}</b>km/h</div></div>${radar ? `<div class="card pil radar">${i('radar')}<span>Radar<br>${dist(radar.d)}</span></div>` : ''}${seguindo ? '' : `<button class="card centrar" data-a="centralizar" aria-label="Centralizar">${MIRA}</button>`}`);
    const resta = rota ? rota.resta || rota.tempo : 0;
    const hora = new Date(Date.now() + resta * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const atalhos = `<div class="cats">${b('voz', 'mic', 'Voz', 'grande on')}${s.v === 'bicicleta' || s.v === 'patinete' ? b('cat:Eletropostos', 'raio', 'Recarga') : b('cat:Postos', 'posto', 'Postos')}${b('cat:Comida', 'comida', 'Comida')}${b('cat:Estacionar', 'p', 'Estac.')}</div>`;
    const mais = `<button class="quad x so-externa" data-a="mais" aria-label="Mais">⋯</button>`;
    const sair = `<button class="quad x" data-a="ir:inicio" aria-label="Tela inicial">${i('casa')}</button>`;
    por('#n-baixo', atalhos + (parada ? `<button class="card op" data-a="semparada">● ${esc(parada.nome)}<span>✕</span></button>` : '') + (rota
      ? `<div class="card eta"><b>${hora}</b><span>${minutos(resta)} · ${dist(rota.falta || rota.metros)}</span>${mais}<button class="quad x extra" data-a="ir:destinos" aria-label="Parada">＋</button>${rota.aprendida ? '<button class="quad x extra" data-a="ponto" aria-label="Salvar ponto">●</button>' : ''}${sair}<button class="quad" data-a="parar" aria-label="Encerrar">${i('x')}</button></div>`
      : `<div class="card eta"><button class="para" data-a="${travado() ? 'ir:destinos' : 'digitar'}">${i('ir')}${esc(s.local || (!eu ? 'Procurando local…' : aviso || 'Para onde?'))}</button>${mais}${sair}</div>`));
  }

  // ---------- guia ----------
  function guiar() {
    const p = [eu.lon, eu.lat], L = rota.pontos;
    const achar = (de, ate) => { let m = { d: 1e9, i: 0, t: 0 }; for (let k = Math.max(0, de); k < Math.min(L.length - 1, ate); k++) { const x = noTrecho(p, L[k], L[k + 1]); if (x.d < m.d) m = { d: x.d, i: k, t: x.t }; } return m; };
    let aqui = achar(rota.i - 3, rota.i + 40);
    if (aqui.d > 60) aqui = achar(0, L.length);
    rota.i = aqui.i;
    const andou = rota.acumulado[aqui.i] + aqui.t * ((rota.acumulado[aqui.i + 1] || 0) - rota.acumulado[aqui.i]);
    const total = rota.acumulado[L.length - 1], falta = total - andou;
    if (falta < 35 && aqui.d < 60) { falar('Você chegou'); return encerrar(); }
    ((rota.variacao && rota.variacao.paradas) || []).forEach((x, k) => {
      if (!rota.avisados[k] && metros(p, [x.lon, x.lat]) < 300) { rota.avisados[k] = true; falar('Ponto salvo à frente'); }
    });
    rota.fora = aqui.d > (s.v === 'a pé' ? 30 : 50) ? rota.fora + 1 : 0;
    if (rota.fora >= 4 && Date.now() - rota.calculada > 15000) { rota.fora = 0; rota.calculada = Date.now(); return refazer(); }
    rota.falta = falta; rota.resta = rota.tempo * falta / total;
    let k = rota.manobras.findIndex(m => m.begin_shape_index > aqui.i);
    if (k < 0) k = rota.manobras.length - 1;
    const m = rota.manobras[k];
    if (!m) return;
    rota.ate = Math.max(0, rota.acumulado[m.begin_shape_index] - andou);
    rota.prox = { type: m.type, indice: m.begin_shape_index, rua: (m.street_names || [])[0] || m.instruction };
    const cedo = motor() ? 350 : s.v === 'a pé' ? 60 : 150, perto = motor() ? 60 : 25;
    const frase = m.verbal_pre_transition_instruction || m.instruction;
    if (rota.ate < perto && !rota.ditas['p' + k]) { rota.ditas['p' + k] = rota.ditas['c' + k] = true; falar(frase); }
    else if (rota.ate < cedo && !rota.ditas['c' + k]) { rota.ditas['c' + k] = true; falar('Em ' + dist(rota.ate).replace(' m', ' metros') + ', ' + frase); }
    avisarRadar();
  }
  async function limiteDaVia() {
    if (!motor() || eu.vel < 8 || Date.now() - consultado < 10000 || (onde && metros([eu.lon, eu.lat], onde) < 80)) return;
    const antes = onde;
    consultado = Date.now(); onde = [eu.lon, eu.lat];
    if (!antes || metros(antes, onde) > 500) return;
    try {
      const r = await valhalla('trace_attributes', { shape: [antes, onde].map(x => ({ lon: x[0], lat: x[1] })), costing: 'auto', shape_match: 'map_snap', filters: { attributes: ['edge.speed_limit'], action: 'include' } });
      const u = r.edges && r.edges[r.edges.length - 1];
      limite = u && u.speed_limit > 0 && u.speed_limit < 200 ? Math.round(u.speed_limit) : 0;
    } catch (e) { limite = 0; }
  }

  // ---------- aprender o caminho: só quando a chegada é num lugar salvo ----------
  let trilha = [], mexeu = 0, chegou = null;
  function registrar() {
    if (eu.idade > 10 || eu.acc > 40) return;
    const p = [+eu.lon.toFixed(6), +eu.lat.toFixed(6)], ultimo = trilha[trilha.length - 1];
    if (ultimo && Date.now() - mexeu > 600000) trilha = [];
    if (!trilha.length || metros(trilha[trilha.length - 1], p) > 30) { trilha.push(p); mexeu = Date.now(); }
    if (trilha.length > 4000) trilha.shift();
    const l = lugares.find(x => x.lat && metros(p, [x.lon, x.lat]) < 100);
    if (!l) { chegou = null; return; }
    if (chegou === l.id) return;
    chegou = l.id;
    const feitos = trilha; trilha = [p]; mexeu = Date.now();
    if (feitos.length > 20 && medir(feitos)[feitos.length - 1] > 1000) aprender(l, feitos, s.v);
  }
  async function aprender(l, feitos, veiculo) {
    l.var = l.var || [];
    if (l.var.some(v => v.v === veiculo && metros(v.pontos[0], feitos[0]) < 800 && junto(feitos, v.pontos) > .8 && junto(v.pontos, feitos) > .8)) return;
    const passo = Math.ceil(feitos.length / 180);
    const forma = feitos.filter((x, k) => !(k % passo) || k === feitos.length - 1).map(x => ({ lon: x[0], lat: x[1] }));
    let v;
    try { v = montar((await valhalla('trace_route', Object.assign({ shape: forma, shape_match: 'map_snap' }, custo()))).trip); }
    catch (e) { return; }
    l.var.push({ v: veiculo, nome: v.nome, principal: v.principal, pontos: v.pontos, manobras: v.manobras, metros: v.metros, tempo: v.tempo, fixa: false, paradas: [] });
    while (l.var.length > 6) l.var.splice(Math.max(0, l.var.findIndex(x => !x.fixa)), 1);
    salvar();
  }

  return {
    abrir, entender, digitou, telaDestinos, telaRotas, resumo, painel,
    guiando: () => !!rota,
    noMapa: () => noMapa,
    saiu: () => { noMapa = false; },
    limite: () => limite,
    cor: () => { if (mapa && mapa.getLayer('rota')) mapa.setPaintProperty('rota', 'line-color', corRota()); },
    mudouVeiculo: () => { limite = 0; if (rota) refazer(); },
    posicao(g) {
      if (!g) return;
      if (g.rumo === undefined || g.vel < 4) g.rumo = eu ? eu.rumo : undefined;
      const primeira = !eu;
      eu = g;
      if (primeira && mapa) mapa.jumpTo({ center: [g.lon, g.lat], zoom: 16 });
      if (g.idade > 15) return;
      if (rota) guiar();
      else if (noMapa && s.tela === 'nav') { radaresPerto(); avisarRadar(); }
      registrar(); limiteDaVia(); acompanhar();
    },
    agir(c, x) {
      const o = opcoes[sel], l = lugares.find(y => y.id === x);
      if (c === 'lugar') { aviso = ''; lugar(x); }
      else if (c === 'cat') procurar(x);
      else if (c === 'local') { if (achados[+x]) escolherLocal(achados[+x]); }
      else if (c === 'recente') { if (recentes[+x]) usar(recentes[+x]); }
      else if (c === 'apagarrecente') { recentes.splice(+x, 1); gravar('meedrive.recentes', recentes); }
      else if (c === 'centralizar') { seguindo = true; acompanhar(); desenha(); }
      else if (c === 'sug') { if (sugeridos[+x]) usar(sugeridos[+x]); }
      else if (c === 'ed') { editando = x; }
      else if (c === 'aqui' && l) { if (!eu) aviso = 'Esperando o GPS'; else { Object.assign(l, { lat: eu.lat, lon: eu.lon, det: '', var: [] }); salvar(); } editando = null; }
      else if (c === 'buscarpara' && l) { salvando = x; editando = null; aviso = 'Definir ' + l.nome; setTimeout(() => { if ($('#q')) $('#q').focus(); }, 50); }
      else if (c === 'excluir') { lugares = lugares.filter(y => y.id !== x); editando = null; salvar(); }
      else if (c === 'sel') { sel = +x; pintar(); }
      else if (c === 'iniciar') comecar();
      else if (c === 'parar') encerrar();
      else if (c === 'opcoes') opc = !opc;
      else if (c === 'modo') { s.modo = x; opc = false; }
      else if (c === 'semparada') { parada = null; const d = rota.destino; rota = null; abrirDestino(d); }
      else if (c === 'voltarnav') { q = ''; sugeridos = []; categoria = null; salvando = null; editando = null; aviso = ''; ir(rota || noMapa ? 'nav' : 'inicio'); }
      else if (c === 'salvar' && destino) { const novo = { id: 'l' + Date.now(), nome: destino.nome.slice(0, 30), lat: destino.lat, lon: destino.lon, var: [] }; lugares.push(novo); destino = novo; salvar(); }
      else if (c === 'fixar' && o && o.aprendida) { const vai = !o.variacao.fixa; destino.var.forEach(v => v.fixa = false); o.variacao.fixa = vai; salvar(); }
      else if (c === 'apagar' && o && o.aprendida) { destino.var = destino.var.filter(v => v !== o.variacao); opcoes.splice(sel, 1); sel = 0; salvar(); pintar(); }
      else if (c === 'ponto' && eu && rota && rota.variacao) { (rota.variacao.paradas = rota.variacao.paradas || []).push({ lat: eu.lat, lon: eu.lon }); salvar(); falar('Ponto salvo'); pintar(); }
    }
  };
})();
