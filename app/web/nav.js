/* Navegação, com base na da launcher mee 3008: mapa OpenFreeMap (MapLibre), rota Valhalla, locais do OpenStreetMap.
   Aqui a busca usa o Photon, que permite sugerir enquanto se digita. Servidores públicos e gratuitos, com limite de uso. */
'use strict';
const Nav = (() => {
  const ROTAS = 'https://valhalla1.openstreetmap.de/', OVER = 'https://overpass-api.de/api/interpreter';
  let mapa, seta, eu = null, destino = null, opcoes = [], sel = 0, rota = null, parada = null, marcos = [];
  let porEndereco = false, ajuste = null, pedidoCat = 0, q = '', sugeridos = [], categoria = null, achados = [], editando = null, salvando = null, opc = false;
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
    if (s.v === 'moto') { costing = 'motorcycle'; if (p['Evitar terra']) o.use_trails = 0; }
    if (motor()) { if (p['Evitar pedágio']) o.use_tolls = 0; if (p['Evitar balsa']) o.use_ferry = 0; if (p['Evitar rodovia']) o.use_highways = 0; }
    // tradicional: via principal, sem atalho por rua local, serviço ou rua de convivência
    if (motor() && s.modo === 'Tradicional') { if (o.use_highways === undefined) o.use_highways = 1; Object.assign(o, { maneuver_penalty: 40, service_penalty: 120, use_living_streets: 0 }); }
    if (motor() && s.modo === 'Mais curta') o.shortest = true;
    if (s.v === 'bicicleta' || s.v === 'patinete') {
      costing = 'bicycle';
      o.use_roads = p['Preferir ciclovia'] ? .35 : .6;
      o.use_hills = p['Evitar subida'] ? .3 : .6;
      if (s.v === 'patinete') { o.cycling_speed = 20; o.bicycle_type = 'City'; }
      if (s.modo === 'Mais curta') o.shortest = true;
    }
    if (s.v === 'a pé') { costing = 'pedestrian'; if (p['Evitar escada']) o.step_penalty = 600; if (p.Atalhos) o.walkway_factor = .8; }
    const pedido = { costing, costing_options: { [costing]: o }, directions_options: { language: 'pt-BR', units: 'kilometers' } };
    // "evitar" no servidor é só preferência: as praças conhecidas da região são bloqueadas no próprio pedido
    if (motor() && p['Evitar pedágio'] && eu && destino) {
      const x = [eu.lon, destino.lon].sort((a, b) => a - b), y = [eu.lat, destino.lat].sort((a, b) => a - b);
      const bloquear = listaPracas().filter(q => q.p[0] > x[0] - .15 && q.p[0] < x[1] + .15 && q.p[1] > y[0] - .15 && q.p[1] < y[1] + .15).slice(0, 45);
      if (bloquear.length) pedido.exclude_locations = bloquear.map(q => ({ lon: q.p[0], lat: q.p[1], radius: 60 }));
    }
    return pedido;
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
  async function valhalla(acao, pedido, corpo, sinal) {
    const c = sinal || (window.AbortController ? new AbortController() : null), prazo = c && setTimeout(() => c.abort(), sinal ? 6000 : 15000), o = c ? { signal: c.signal } : {};
    try {
      const r = await (corpo ? fetch(ROTAS + acao, Object.assign(o, { method: 'POST', body: JSON.stringify(pedido) })) : fetch(ROTAS + acao + '?json=' + encodeURIComponent(JSON.stringify(pedido)), o));
      return await r.json();
    } catch (e) { throw new Error(e.name === 'AbortError' ? 'tempo esgotado' : 'erro de rede'); } finally { clearTimeout(prazo); }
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
    return Object.assign({ pontos, manobras, pedagio: !!trip.summary.has_toll, tempo: trip.summary.time, metros: trip.summary.length * 1000 }, via(manobras));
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
      try { juntar(await valhalla('route', Object.assign({}, base, { exclude_locations: (base.exclude_locations || []).concat(fora).slice(0, 49) }))); } catch (e) { break; }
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
  const PRINCIPAL = ['motorway', 'trunk', 'primary'], LOCAL = ['residential', 'service_other', 'unclassified', 'living_street'];
  const curto = n => n.replace(/^Arco Rodoviário.*/i, 'Arco Metropolitano').replace(/^Rodovia (Presidente )?Dutra$/i, 'Dutra').replace(/^Rodovia Presidente /i, 'Rod. ').replace(/^Avenida /i, 'Av. ').replace(/^Rodovia /i, 'Rod. ').replace(/^Estrada /i, 'Estr. ');
  /** pergunta ao servidor por quais vias a rota passa */
  async function analisar(o) {
    try {
      const t = await valhalla('trace_attributes', { shape: o.pontos.map(p => ({ lon: p[0], lat: p[1] })), costing: 'auto', shape_match: 'walk_or_snap',
        filters: { attributes: ['edge.road_class', 'edge.names', 'edge.length', 'edge.speed_limit', 'edge.begin_shape_index', 'edge.end_shape_index', 'edge.tunnel', 'edge.bridge'], action: 'include' } }, true);
      if (!t.edges) return;
      const limites = [], vias = {}, obras = [];
      let total = 0, principal = 0, local = 0;
      t.edges.forEach((a, ordem) => {
        const km = a.length || 0, v = a.speed_limit > 0 && a.speed_limit < 200 ? Math.round(a.speed_limit) : 0;
        for (let k = a.begin_shape_index; k <= a.end_shape_index; k++) limites[k] = v;
        total += km;
        if (a.tunnel || a.bridge) obras.push(a.begin_shape_index);
        if (PRINCIPAL.indexOf(a.road_class) >= 0) principal += km;
        if (LOCAL.indexOf(a.road_class) >= 0) local += km;
        const nomes = a.names || [], n = nomes.find(x => !/^[A-Z]{2}[- ]?\d/.test(x)) || nomes[0];
        if (!n) return;
        const x = vias[n] || (vias[n] = { n, km: 0, forte: 0, ordem });
        x.km += km; if (PRINCIPAL.indexOf(a.road_class) >= 0) x.forte += km;
      });
      const todas = Object.values(vias), minimo = Math.max(1.2, total * .08);
      let grandes = todas.filter(x => x.forte >= minimo);
      if (!grandes.length) grandes = todas.slice().sort((a, b) => b.forte - a.forte || b.km - a.km).slice(0, 2);
      grandes = grandes.sort((a, b) => b.forte - a.forte).slice(0, 4).sort((a, b) => a.ordem - b.ordem);
      Object.assign(o, { limites, obras, classes: { total, principal, local }, vias: grandes.map(x => x.n) });
      if (grandes.length) { o.nome = 'Via ' + grandes.map(x => curto(x.n)).join(' → '); o.principal = grandes.slice().sort((a, b) => b.km - a.km)[0].n; }
    } catch (e) { /* fica o nome simples */ }
  }
  const conversoes = o => o.manobras.filter(m => m.type >= 9 && m.type <= 16).length;
  /** a recomendada vem primeiro: tradicional pesa rua local e conversões, não só o relógio */
  async function classificar(lista) {
    await Promise.all(lista.filter(o => !o.aprendida && !o.vias).map(analisar));
    const nota = o => o.tempo + (s.modo === 'Tradicional' && o.classes ? o.classes.local * 150 + conversoes(o) * 15 + (1 - o.classes.principal / (o.classes.total || 1)) * o.tempo * .5 : 0);
    if (s.modo === 'Mais curta') lista.sort((a, b) => a.metros - b.metros);
    else lista.sort((a, b) => nota(a) - nota(b));
    // evitando pedágio, a rota sem cobrança vem primeiro, desde que não seja por rua local
    if (motor() && s.pref[s.v]['Evitar pedágio']) {
      const local = o => o.classes ? o.classes.local : 0, teto = Math.min.apply(null, lista.map(local)) + 1.5;
      const livre = o => !(o.pedagios || []).length && local(o) <= teto ? 0 : 1;
      lista.sort((a, b) => livre(a) - livre(b));
    }
    const r = lista[0];
    if (!r || lista.length < 2) return lista;
    const outras = lista.slice(1), parte = o => o.classes ? o.classes.principal / (o.classes.total || 1) : 0;
    const evitada = [].concat.apply([], outras.map(o => o.vias || [])).find(v => r.vias && r.vias.indexOf(v) < 0 && /brasil/i.test(v));
    r.motivo = s.modo === 'Mais curta' ? 'menor distância' : evitada ? 'evita a ' + curto(evitada)
      : outras.every(o => parte(r) >= parte(o)) && r.classes ? 'mais tradicional' : outras.every(o => conversoes(r) <= conversoes(o)) ? 'menos conversões' : 'melhor equilíbrio';
    const cr = Pedagio.custo(r.pedagios || [], s.v);
    const caro = Math.max.apply(null, outras.map(o => { const c = Pedagio.custo(o.pedagios || [], s.v); return c.sem ? 0 : c.soma; }));
    if (motor() && !cr.sem && caro - cr.soma >= 3) r.motivo += ' · economiza ' + Pedagio.dinheiro(caro - cr.soma);
    outras.forEach(o => { if (o.classes && r.classes && o.tempo < r.tempo - 120 && o.classes.local > r.classes.local + .5) o.atalho = true; });
    return lista;
  }
  const partida = () => { const de = { lat: eu.lat, lon: eu.lon }; if (eu.rumo !== undefined && eu.vel > 8) de.heading = Math.round(eu.rumo); return de; };

  /* de onde a rota nova deve sair: onde a pessoa vai estar quando a resposta chegar */
  function partidaPrevista() {
    const de = partida();
    if (eu.rumo !== undefined && eu.vel > 8) {
      const d = eu.vel / 3.6 * Math.min(latencia, 2500) / 1000, r = eu.rumo * Math.PI / 180;
      de.lat += Math.cos(r) * d / 111195; de.lon += Math.sin(r) * d / (111195 * Math.cos(de.lat * Math.PI / 180));
    }
    return de;
  }
  // ---------- mapa ----------
  const corDestaque = () => CORES[s.cor][0];
  const corRota = () => ['match', ['get', 'tipo'], 'sel', corDestaque(), 'feita', tinta().feita, tinta().outra];
  let claro = false;
  const MAPA = { escuro: { fundo: '#17191d', agua: '#1d2c38', locais: '#353a42', medias: '#474d57', principais: '#5a606b', nome: '#c2c7cf', feita: '#a9adb6', outra: '#777c85', ligacao: '#c2c7cf', seta: '#fff', borda: '#000', destino: '#ffffff' },
    claro: { fundo: '#eef0f2', agua: '#b4d3ec', locais: '#d4d8de', medias: '#bcc1ca', principais: '#a3a9b5', nome: '#33373f', feita: '#70757f', outra: '#8d94a1', ligacao: '#4a4f59', seta: '#15171a', borda: '#fff', destino: '#15171a' } };
  const tinta = () => MAPA[claro ? 'claro' : 'escuro'];
  function tema(novo) { claro = novo; tingir(); }
  function tingir() {
    if (!mapa || !mapa.getLayer || !mapa.getLayer('nomes')) return;
    const t = tinta();
    mapa.setPaintProperty('fundo', 'background-color', t.fundo);
    ['agua'].forEach(n => mapa.setPaintProperty(n, 'fill-color', t.agua));
    ['locais', 'medias', 'principais'].forEach(n => mapa.setPaintProperty(n, 'line-color', t[n]));
    mapa.setPaintProperty('nomes', 'text-color', t.nome);
    mapa.setPaintProperty('nomes', 'text-halo-color', t.fundo);
    mapa.setPaintProperty('ligacao', 'line-color', t.ligacao);
    mapa.setPaintProperty('rota', 'line-color', corRota());
    const p = seta && seta.getElement().querySelector('path');
    if (p) { p.style.fill = t.seta; p.style.stroke = t.borda; }
    pintar();
  }
  const linhaGeo = (tipo, c) => ({ type: 'Feature', properties: { tipo }, geometry: { type: 'LineString', coordinates: c } });
  /* a parte já percorrida fica cinza; no desvio, a rota velha apaga e um tracejado liga até onde a pessoa está */
  function desenhoRotas() {
    let f;
    if (rota) {
      const m = quadro.m, P = rota.pontos;
      if (rota.desvio) f = [linhaGeo('outra', P)];
      else if (m === null) f = [linhaGeo('sel', P)];
      else { const x = noCaminho(m); f = [linhaGeo('feita', P.slice(0, x.k + 1).concat([x.p])), linhaGeo('sel', [x.p].concat(P.slice(x.k + 1)))]; }
    } else f = opcoes.map((o, k) => linhaGeo(k === sel ? 'sel' : 'outra', o.pontos)).sort((a, b) => (a.properties.tipo === 'sel') - (b.properties.tipo === 'sel'));
    return { type: 'FeatureCollection', features: f.filter(x => x.geometry.coordinates.length > 1) };
  }
  function ligacao() {
    const f = [];
    if (rota && rota.desvio && eu) f.push(linhaGeo('ligacao', [[eu.lon, eu.lat], rota.pontos[rota.i]]));
    return { type: 'FeatureCollection', features: f };
  }
  const rua = (id, classes, cor, fina, larga) => ({ id, type: 'line', source: 'osm', 'source-layer': 'transportation',
    filter: ['match', ['get', 'class'], classes, true, false], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': cor, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, fina, 17, larga] } });
  let noMapa = false, radarEm = null, radarQuando = 0;
  function abrir() {
    noMapa = true;
    if (mapa) return setTimeout(() => { mapa.resize(); pintar(); }, 30);
    if (document.querySelector('script[data-mapa]')) return;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'lib/maplibre-gl.css';
    const js = document.createElement('script'); js.src = 'lib/maplibre-gl.js'; js.dataset.mapa = '1';
    js.onload = () => {
      try {
        mapa = new maplibregl.Map({ container: 'mapa', attributionControl: false, pitch: 45, zoom: eu ? 15.5 : 3, center: eu ? [eu.lon, eu.lat] : [-51, -14],
          style: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
            sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, rota: { type: 'geojson', data: desenhoRotas() }, ligacao: { type: 'geojson', data: ligacao() } },
            layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#17191d' } },
              { id: 'agua', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': '#1d2c38' } },
              rua('locais', ['minor', 'service', 'path'], '#353a42', 1, 10), rua('medias', ['secondary', 'tertiary'], '#474d57', 1.5, 14),
              rua('principais', ['motorway', 'trunk', 'primary'], '#5a606b', 2.5, 19),
              { id: 'rota', type: 'line', source: 'rota', layout: { 'line-cap': 'round', 'line-join': 'round' },
                paint: { 'line-color': corRota(), 'line-width': ['match', ['get', 'tipo'], 'sel', 11, 'feita', 11, 7] } },
              { id: 'ligacao', type: 'line', source: 'ligacao', paint: { 'line-color': '#c2c7cf', 'line-width': 4, 'line-dasharray': [1, 1.5] } },
              { id: 'nomes', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 13,
                layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 14 },
                paint: { 'text-color': '#c2c7cf', 'text-halo-color': '#17191d', 'text-halo-width': 1.5 } }] } });
      } catch (e) { aviso = 'O mapa não abriu'; console.error(e.message); return; }
      mapa.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-left');
      const el = document.createElement('div');
      el.innerHTML = '<svg viewBox="0 0 40 44" style="width:40px;height:44px"><path d="M20 2l18 40-18-9-18 9z" style="fill:#fff;stroke:#000"/></svg>';
      el.style.zIndex = 5;
      seta = new maplibregl.Marker({ element: el, rotationAlignment: 'map' }).setLngLat(mapa.getCenter()).addTo(mapa);
      mapa.on('load', () => { tingir(); animar(); centrarAjuste(); });
      // qualquer gesto da pessoa (arrastar, pinça, girar) solta o mapa e mostra o botão de centralizar
      const soltar = e => { if (e.originalEvent && seguindo) { seguindo = false; desenha(); } };
      ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'].forEach(n => mapa.on(n, soltar));
      // mover a câmera cancela o gesto em andamento: com o dedo no mapa ela fica quieta
      const caixa = mapa.getCanvasContainer(), dedo = e => { dedos = e.touches ? e.touches.length : e.type === 'mousedown' ? 1 : 0; };
      ['touchstart', 'touchend', 'touchcancel', 'mousedown'].forEach(n => caixa.addEventListener(n, dedo, { passive: true }));
      window.addEventListener('mouseup', () => { dedos = 0; });
    };
    document.head.append(css, js);
  }
  const MIRA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';
  /* entre um registro do GPS e outro o cursor desliza pela linha com a última velocidade; sem sinal, segue estimado */
  let fixo = null, quadro = { m: null, lon: null, lat: null, rumo: 0, zoom: 15.5 }, ultimoQuadro = 0, ultimoTraco = 0, andando = false, dedos = 0;
  function noCaminho(m) {
    const A = rota.acumulado, P = rota.pontos;
    let a = 0, z = A.length - 1;
    while (z - a > 1) { const k = (a + z) >> 1; if (A[k] <= m) a = k; else z = k; }
    const f = Math.max(0, Math.min(1, (m - A[a]) / (A[z] - A[a] || 1)));
    return { k: a, p: [P[a][0] + (P[z][0] - P[a][0]) * f, P[a][1] + (P[z][1] - P[a][1]) * f], rumo: azimute(P[a], P[z]) };
  }
  const volta = (de, para) => ((para - de + 540) % 360) - 180;
  function zoomAlvo() {
    if (!rota) return 15.8;
    const perto = Math.max(220, (fixo ? fixo.vel / 3.6 : 0) * 9);
    return rota.ate !== undefined && rota.ate < perto ? 17.6 : 15.3;
  }
  function animar() {
    if (andando) return;
    andando = true;
    const passo = () => {
      requestAnimationFrame(passo);
      const agora = Date.now();
      if (!mapa || !seta || !fixo || s.tela !== 'nav' || document.hidden || agora - ultimoQuadro < 33) return;
      const dt = Math.min(.25, (agora - ultimoQuadro) / 1000); ultimoQuadro = agora;
      const idade = (agora - fixo.t) / 1000, v = fixo.vel > 3 ? fixo.vel / 3.6 : 0;
      let rumo = fixo.rumo;
      if (rota && fixo.m !== null && !rota.desvio) {
        const alvo = fixo.m + v * Math.min(idade, 180);
        if (quadro.m === null || Math.abs(alvo - quadro.m) > 300) quadro.m = alvo;
        else quadro.m += v * dt * (idade < 180) + (alvo - quadro.m - v * dt) * Math.min(1, dt * 1.6);
        quadro.m = Math.max(0, Math.min(rota.acumulado[rota.acumulado.length - 1], quadro.m));
        const x = noCaminho(quadro.m);
        quadro.lon = x.p[0]; quadro.lat = x.p[1]; rumo = x.rumo;
      } else {
        quadro.m = null;
        const d = v * Math.min(idade, 2), r = (fixo.rumo || 0) * Math.PI / 180;
        const lon = fixo.lon + Math.sin(r) * d / (111195 * Math.cos(fixo.lat * Math.PI / 180)), lat = fixo.lat + Math.cos(r) * d / 111195;
        if (quadro.lon === null || metros([quadro.lon, quadro.lat], [lon, lat]) > 300) { quadro.lon = lon; quadro.lat = lat; }
        else { quadro.lon += (lon - quadro.lon) * Math.min(1, dt * 4); quadro.lat += (lat - quadro.lat) * Math.min(1, dt * 4); }
      }
      if (rumo !== undefined) quadro.rumo += volta(quadro.rumo, rumo) * Math.min(1, dt * 3);
      quadro.zoom += (zoomAlvo() - quadro.zoom) * Math.min(1, dt * 1.5);
      seta.setLngLat([quadro.lon, quadro.lat]).setRotation(quadro.rumo);
      if (seguindo && !ajuste && !dedos) mapa.jumpTo({ center: [quadro.lon, quadro.lat], bearing: quadro.rumo, zoom: quadro.zoom, pitch: 45,
        padding: { top: window.innerHeight < 560 ? 60 : 160, bottom: 0, left: 0, right: 0 } });
      if (rota && agora - ultimoTraco > 700 && mapa.getSource('rota')) { ultimoTraco = agora; mapa.getSource('rota').setData(desenhoRotas()); }
    };
    requestAnimationFrame(passo);
  }
  const CAMERA = '<svg viewBox="0 0 24 24"><path d="M3 8h3l2-3h8l2 3h3v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  function pintar() {
    if (!mapa || !window.maplibregl) return;
    if (mapa.getSource('rota')) { mapa.getSource('rota').setData(desenhoRotas()); mapa.getSource('ligacao').setData(ligacao()); }
    marcos.forEach(m => m.remove());
    const ponto = (p, cor) => new maplibregl.Marker({ color: cor, scale: .8 }).setLngLat([p.lon, p.lat]).addTo(mapa);
    const selo = (classe, html, p) => { const el = document.createElement('div'); el.className = classe; el.innerHTML = html; return new maplibregl.Marker({ element: el }).setLngLat(p).addTo(mapa); };
    marcos = [];
    if (destino && destino.lat && !ajuste) marcos.push(ponto(destino, tinta().destino));
    if (parada) marcos.push(ponto(parada, corDestaque()));
    radares.forEach(r => marcos.push(selo('radar-mapa', CAMERA, r.p)));
    // plaquinha só onde o limite da via muda
    if (rota && rota.limites) {
      let antes = 0, onde = -1e9, n = 0;
      rota.limites.forEach((v, k) => {
        if (!v || v === antes) return;
        if (antes && rota.acumulado[k] - onde > 250 && n < 40) { marcos.push(selo('placa-mapa', v, rota.pontos[k])); onde = rota.acumulado[k]; n++; }
        antes = v;
      });
    }
    if (!rota && s.tela === 'rotas') opcoes.forEach((o, k) => {
      // o rótulo vai no trecho em que a rota mais se afasta das outras
      const passo = Math.max(1, o.pontos.length / 30 | 0), outras = opcoes.filter(x => x !== o).map(x => x.pontos.filter((p, n) => !(n % Math.max(1, x.pontos.length / 60 | 0))));
      let melhor = o.pontos[o.pontos.length / 2 | 0], longe = -1;
      for (let n = o.pontos.length * .2 | 0; n < o.pontos.length * .8; n += passo) {
        const d = Math.min.apply(null, outras.map(l => Math.min.apply(null, l.map(p => metros(p, o.pontos[n])))).concat(1e9));
        if (d > longe) { longe = d; melhor = o.pontos[n]; }
      }
      const c = Pedagio.custo(o.pedagios || [], s.v), el = document.createElement('button');
      el.className = 'rotulo' + (k === sel ? ' on' : '');
      el.textContent = minutos(o.tempo) + (motor() && c.n && c.soma ? ' · ' + (c.sem ? '' : '~') + Pedagio.dinheiro(c.soma) + (c.sem ? '+' : '') : '');
      el.addEventListener('click', e => { e.stopPropagation(); agir('sel:' + k); });
      marcos.push(new maplibregl.Marker({ element: el }).setLngLat(melhor).addTo(mapa));
    });
    const v = rota && rota.variacao;
    if (v) (v.paradas || []).forEach(p => marcos.push(ponto(p, '#ffb06a')));
  }
  function enquadrar() {
    if (!mapa || !opcoes.length || rota || s.tela !== 'rotas') return;
    const b = new maplibregl.LngLatBounds();
    opcoes.forEach(o => o.pontos.forEach(p => b.extend(p)));
    const h = window.innerHeight;
    seguindo = false;
    mapa.fitBounds(b, { padding: { top: 80, bottom: Math.round(h * .55), left: 30, right: 30 }, pitch: 0, bearing: 0, duration: 600 });
  }

  // ---------- postos das bandeiras escolhidas (base da ANP guardada no aparelho) ----------
  const BANDEIRAS = ['BR', 'Ipiranga', 'Shell'];
  const DISTRIBUIDORA = { BR: /VIBRA|PETROBRAS/i, Ipiranga: /IPIRANGA/i, Shell: /RAIZEN|RAÍZEN|SHELL/i };
  const UFS = { Acre: 'AC', Alagoas: 'AL', 'Amapá': 'AP', Amazonas: 'AM', Bahia: 'BA', 'Ceará': 'CE', 'Distrito Federal': 'DF', 'Espírito Santo': 'ES', 'Goiás': 'GO', 'Maranhão': 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', 'Pará': 'PA', 'Paraíba': 'PB', 'Paraná': 'PR', Pernambuco: 'PE', 'Piauí': 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', 'Rondônia': 'RO', Roraima: 'RR', 'Santa Catarina': 'SC', 'São Paulo': 'SP', Sergipe: 'SE', Tocantins: 'TO' };
  const embutida = window.POSTOS_BASE || { uf: '', data: '2000-01-01', postos: [] };
  let bases = ler('meedrive.postos', {}), todos = null, selos = {}, posto = null, sincronizado = 0;
  function listaPostos() {
    if (!todos) {
      const b = Object.assign({}, bases);
      if (embutida.uf && !(b[embutida.uf] && b[embutida.uf].data > embutida.data)) b[embutida.uf] = embutida;
      todos = [].concat.apply([], Object.keys(b).map(uf => b[uf].postos));
    }
    return todos;
  }
  /** uma vez por mês, baixa da ANP o estado onde a pessoa está; o mapa consulta só a cópia local */
  async function sincronizarPostos() {
    if ((!s.postos && !s.pedagios) || !eu || rota || Date.now() - sincronizado < 6 * 3600000) return;
    sincronizado = Date.now();
    try {
      const r = await (await fetch(`https://photon.komoot.io/reverse?lat=${eu.lat.toFixed(2)}&lon=${eu.lon.toFixed(2)}`)).json();
      const uf = UFS[((r.features[0] || {}).properties || {}).state];
      if (!uf) return;
      if (!rota) sincronizarPedagios(uf);
      const atual = bases[uf] || (embutida.uf === uf ? embutida : null);
      if (atual && Date.now() - Date.parse(atual.data) < 30 * 86400000) return;
      // posição já conferida no OpenStreetMap vale mais que a da ANP
      const conferida = {};
      listaPostos().forEach(p => { conferida[p[4]] = p; });
      const lista = [];
      for (let pagina = 1, total = 1; pagina <= total; pagina++) {
        const resp = await http(`https://revendedoresapi.anp.gov.br/v1/combustivel?uf=${uf}&numeropagina=${pagina}`);
        const j = JSON.parse(resp.texto);
        total = j.searchPageFilter.totalPagina;
        j.data.forEach(x => {
          const b = BANDEIRAS.find(n => DISTRIBUIDORA[n].test(x.distribuidora));
          if (!b) return;
          const velho = conferida[x.cnpj], nome = x.razaoSocial.replace(/\s+(LTDA|EIRELI|S\/?A)\b.*$/i, '').slice(0, 40);
          if (velho) return lista.push([velho[0], velho[1], b, velho[3], x.cnpj]);
          const lat = String(x.latitude).replace(',', '.'), lon = String(x.longitude).replace(',', '.');
          if (!/\.\d{4}/.test(lat) || !/\.\d{4}/.test(lon) || !(+lat > -34 && +lat < 6 && +lon > -74 && +lon < -34)) return;
          lista.push([+lat, +lon, b, nome, x.cnpj]);
        });
      }
      if (lista.length < (atual ? atual.postos.length / 2 : 1)) return;      // resposta cortada não apaga a cópia boa
      bases[uf] = { uf, data: new Date().toISOString().slice(0, 10), postos: lista };
      todos = null; gravar('meedrive.postos', bases);
    } catch (e) { /* sem internet: segue com a cópia que tem */ }
  }
  /** só os que cabem sem virar mancha: de longe nenhum; de perto, no máximo 12 e sem encostar */
  function atualizarPostos() {
    if (!mapa || !window.maplibregl) return;
    sincronizarPostos();
    const quero = {};
    if (s.postos && s.bandeiras.length && !ajuste && s.tela === 'nav' && mapa.getZoom() >= 13.5) {
      const b = mapa.getBounds(), c = mapa.getCenter();
      const ocupado = radares.map(r => mapa.project(r.p));
      listaPostos().filter(p => s.bandeiras.indexOf(p[2]) >= 0 && b.contains([p[1], p[0]]))
        .sort((x, y) => metros([c.lng, c.lat], [x[1], x[0]]) - metros([c.lng, c.lat], [y[1], y[0]]))
        .forEach(p => {
          if (Object.keys(quero).length >= 12) return;
          const q = mapa.project([p[1], p[0]]);
          if (ocupado.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 36)) return;
          ocupado.push(q); quero[p[4]] = p;
        });
    }
    Object.keys(selos).forEach(k => { if (!quero[k]) { selos[k].remove(); delete selos[k]; } });
    Object.keys(quero).forEach(k => {
      if (selos[k]) return;
      const p = quero[k], el = document.createElement('button');
      el.className = 'posto-mapa'; el.setAttribute('aria-label', 'Posto ' + p[2]); el.innerHTML = `<img src="postos/${p[2]}.png" alt="">`;
      el.addEventListener('click', e => { e.stopPropagation(); posto = p; s.player = false; desenha(); });
      selos[k] = new maplibregl.Marker({ element: el }).setLngLat([p[1], p[0]]).addTo(mapa);
    });
    if (posto && (!s.postos || s.bandeiras.indexOf(posto[2]) < 0)) posto = null;
  }
  function cartaoPosto() {
    if (!posto) return '';
    return `<div class="card posto"><header><img src="postos/${posto[2]}.png" alt=""><div><b>${esc(posto[3])}</b><span>${posto[2]}${eu ? ' · ' + dist(metros([eu.lon, eu.lat], [posto[1], posto[0]])) : ''}</span></div><button data-a="fecharposto" aria-label="Fechar">${i('x')}</button></header>
      <div>${rota ? '<button data-a="irposto:parada">Parar aqui</button>' : ''}<button class="ir" data-a="irposto:destino">${rota ? 'Novo destino' : 'Traçar rota'}</button></div></div>`;
  }

  // ---------- pedágios (base guardada no aparelho; nada de rede na hora da conta) ----------
  const baseEmbutida = window.PEDAGIOS_BASE || { uf: '', data: '2000-01-01', pracas: [] };
  let basesPed = ler('meedrive.pedagios', {}), pracas = null, perto = null, selosPed = {}, praca = null, syncPed = 0, avisoFF = null;
  function listaPracas() {
    if (!pracas) {
      const b = Object.assign({}, basesPed);
      if (baseEmbutida.uf && !(b[baseEmbutida.uf] && b[baseEmbutida.uf].data > baseEmbutida.data)) b[baseEmbutida.uf] = baseEmbutida;
      pracas = [].concat.apply([], Object.keys(b).map(uf => b[uf].pracas));
      perto = Pedagio.indice(pracas);
    }
    return pracas;
  }
  const pedagiosDa = pontos => { if (!motor()) return []; listaPracas(); return Pedagio.naRota(perto, pontos); };
  function textoPedagio(o) {
    if (!motor()) return '';
    const c = Pedagio.custo(o.pedagios || [], s.v);
    if (!c.n) return o.pedagio ? 'Pedágio sem tarifa' : 'Sem pedágio';
    const n = c.n > 1 ? c.n + ' pedágios · ' : 'Pedágio ';
    if (c.sem === c.n) return n + 'sem tarifa';
    return n + (c.sem ? Pedagio.dinheiro(c.soma) + ' + ' + c.sem + ' sem tarifa' : c.soma ? '~' + Pedagio.dinheiro(c.soma) : 'isento');
  }
  const precoPraca = x => { const v = Pedagio.valor(x, s.v); return v === null ? 'sem tarifa' : v ? Pedagio.dinheiro(v) : 'isento'; };
  async function sincronizarPedagios(uf) {
    const atual = basesPed[uf] || (baseEmbutida.uf === uf ? baseEmbutida : null);
    if (atual && Date.now() - Date.parse(atual.data) < 30 * 86400000) return;
    try {
      const e = await overpass(`[out:json][timeout:60];area["ISO3166-2"="BR-${uf}"]->.a;(node["barrier"="toll_booth"](area.a);node["highway"="toll_gantry"](area.a););out meta;way(bn)["highway"];out body geom;`);
      const novas = Pedagio.converter(e);
      if (novas.length < (atual ? atual.pracas.length / 2 : 1)) return;
      listaPracas().filter(x => x.fonte === 'ANTT').forEach(o => {          // o preço oficial continua valendo
        const n = novas.find(y => Pedagio.metros(o.p, y.p) < 100);
        if (n) Object.assign(n, { tarifa: o.tarifa, fonte: o.fonte, data: o.data, nome: o.nome });
      });
      basesPed[uf] = { uf, data: new Date().toISOString().slice(0, 10), pracas: novas };
      pracas = null; gravar('meedrive.pedagios', basesPed);
    } catch (e) { /* segue com a cópia que tem */ }
  }
  const CANCELA = '<svg viewBox="0 0 24 24"><path d="M4 21V4h16v17M4 9h16M9 9v4M15 9v4"/></svg>';
  function atualizarPedagios() {
    if (!mapa || !window.maplibregl) return;
    const quero = {};
    if (s.pedagios && motor() && !ajuste && (s.tela === 'nav' || s.tela === 'rotas') && mapa.getZoom() >= 12) {
      const b = mapa.getBounds(), ocupado = [];
      listaPracas().forEach((x, k) => {
        if (!b.contains(x.p) || Object.keys(quero).length >= 10) return;
        const q = mapa.project(x.p);
        if (ocupado.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 36)) return;
        ocupado.push(q); quero[k + ':' + x.p] = x;
      });
    }
    Object.keys(selosPed).forEach(k => { if (!quero[k]) { selosPed[k].remove(); delete selosPed[k]; } });
    Object.keys(quero).forEach(k => {
      if (selosPed[k]) return;
      const x = quero[k], el = document.createElement('button');
      el.className = 'pedagio-mapa' + (x.ff ? ' ff' : ''); el.setAttribute('aria-label', x.ff ? 'Free flow' : 'Pedágio'); el.innerHTML = x.ff ? CANCELA : 'R$';
      el.addEventListener('click', e => { e.stopPropagation(); praca = x; posto = null; s.player = false; desenha(); });
      selosPed[k] = new maplibregl.Marker({ element: el }).setLngLat(x.p).addTo(mapa);
    });
    if (praca && !s.pedagios) praca = null;
  }
  function cartaoPraca() {
    if (!praca) return '';
    const d = praca.data ? praca.data.split('-').reverse().join('/') : 'sem data';
    return `<div class="card posto"><header><i class="pedagio-mapa ${praca.ff ? 'ff' : ''}">${praca.ff ? CANCELA : 'R$'}</i><div><b>${esc(praca.nome)}</b><span>${esc([praca.via, praca.ff ? 'free flow' : ''].filter(Boolean).join(' · '))}</span></div><button data-a="fecharposto" aria-label="Fechar">${i('x')}</button></header>
      <p><strong>${precoPraca(praca)}</strong> <small>${praca.fonte} · ${d}</small></p></div>`;
  }
  /* free flow: guarda a passagem com o prazo de pagamento (30 dias) */
  function passouFreeFlow(x) {
    const lista = ler('meedrive.freeflow', []), agora = Date.now();
    if (lista.some(y => y.nome === x.nome && agora - y.quando < 3600000)) return;
    const prazo = new Date(agora + 30 * 86400000).toLocaleDateString('pt-BR').slice(0, 5);
    gravar('meedrive.freeflow', lista.concat({ nome: x.nome, valor: precoPraca(x), quando: agora, prazo }).slice(-30));
    avisoFF = { texto: 'Free flow registrado<br>pague até ' + prazo, ate: agora + 20000 };
  }
  const freeflow = () => ler('meedrive.freeflow', []).filter(y => Date.now() - y.quando < 30 * 86400000).reverse()
    .map(y => `<div class="card op">${esc(y.nome)}<span>${esc(y.valor)} · até ${y.prazo}</span></div>`).join('');
  /** sem rota: praça à frente no sentido em que a pessoa vai */
  function pedagioLivre() {
    if (rota || !motor() || !eu || eu.rumo === undefined) return null;
    listaPracas();
    let melhor = null;
    perto([eu.lon, eu.lat], x => {
      const d = Pedagio.metros([eu.lon, eu.lat], x.p);
      if (x.rumo !== null && Pedagio.difere(eu.rumo, x.rumo) > 45) return;
      if (x.ff && d < 40) passouFreeFlow(x);
      if (d < 1000 && d > 40 && Pedagio.difere(eu.rumo, Pedagio.azimute([eu.lon, eu.lat], x.p)) < 30 && (!melhor || d < melhor.d)) melhor = { d, x };
    });
    if (!melhor) return null;
    const x = melhor.x, texto = (x.ff ? 'Free flow' : 'Pedágio') + ' · ' + precoPraca(x);
    if (!x.dito && s.alertas['Pedágio por voz']) { x.dito = true; falar(texto.replace(' ·', ','), 'alerta'); setTimeout(() => { x.dito = false; }, 600000); }
    return s.alertas['Pedágio'] ? { texto, falta: melhor.d } : null;
  }

  // ---------- escolher destino ----------
  let carregando = false, tocou = false, evitando = false, temposTela = null;
  async function abrirDestino(d) {
    lembrar(d);
    destino = d; rota = null; parada = null; opcoes = []; sel = 0; categoria = null; q = ''; sugeridos = [];
    const pedido = ++pedidoRota, t0 = Date.now(), vale = () => pedido === pedidoRota;
    if (!eu) { carregando = false; aviso = 'Esperando o GPS'; return ir('rotas'); }
    aviso = ''; carregando = true; tocou = false; temposTela = { tela: 0 }; ir('rotas');
    temposTela.tela = Date.now() - t0;
    const aprendidas = (d.var || []).filter(v => v.v === s.v && metros([eu.lon, eu.lat], v.pontos[0]) < 3000)
      .map(v => Object.assign({}, v, { variacao: v, aprendida: true }));
    const juntar = novas => {
      novas.forEach(n => { if (opcoes.filter(o => !o.aprendida).length < 3 && opcoes.every(o => junto(n.pontos, o.pontos) < .65)) { n.pedagios = pedagiosDa(n.pontos); opcoes.push(n); } });
    };
    const mostrar = () => { pintar(); desenha(); };
    const primeira = valhalla('route', Object.assign({ locations: [partida(), { lat: d.lat, lon: d.lon }] }, custo())).then(r => {
      if (!vale() || !r.trip || opcoes.length) return;
      juntar([montar(r.trip)]); temposTela.primeira = Date.now() - t0; mostrar(); setTimeout(enquadrar, 50);
    }, () => { });
    try {
      const novas = await caminhos(partida(), d);
      await primeira;
      if (!vale()) return;
      juntar(novas); aprendidas.forEach(a => { a.pedagios = pedagiosDa(a.pontos); opcoes.push(a); }); mostrar(); setTimeout(enquadrar, 50);
      await Promise.all(opcoes.filter(o => !o.aprendida).map(o => analisar(o).then(() => { if (vale()) desenha(); })));
      if (!vale()) return;
      // evitar pedágio não pode virar atalho por rua local: se só sobrar isso, mostra a tradicional com o custo
      if (motor() && s.pref[s.v]['Evitar pedágio']) {
        s.pref[s.v]['Evitar pedágio'] = false; const paga = custo(); s.pref[s.v]['Evitar pedágio'] = true;
        const r = await valhalla('route', Object.assign({ locations: [partida(), { lat: d.lat, lon: d.lon }] }, paga));
        if (r.trip && vale()) {
          const t = montar(r.trip); t.pedagios = pedagiosDa(t.pontos); await analisar(t);
          if (t.classes && opcoes.every(o => !o.classes || o.classes.local > t.classes.local + 1.5) && opcoes.every(o => junto(t.pontos, o.pontos) < .9)) { t.forcada = true; opcoes.push(t); }
        }
      }
      const escolhido = tocou && opcoes[sel];
      await classificar(opcoes);
      if (!vale()) return;
      const f = opcoes.findIndex(o => o.forcada);
      if (f > 0) opcoes.unshift(opcoes.splice(f, 1)[0]);
      const fixa = opcoes.findIndex(o => o.variacao && o.variacao.fixa);
      sel = escolhido ? Math.max(0, opcoes.indexOf(escolhido)) : Math.max(0, fixa);
      aviso = opcoes.length ? '' : 'Sem caminho';
    } catch (e) { if (!vale()) return; if (!opcoes.length) { opcoes = aprendidas; aviso = 'Sem internet'; } }
    carregando = false; temposTela.tudo = Date.now() - t0; window.temposRota = temposTela;
    mostrar(); setTimeout(enquadrar, 100);
  }
  function comecar() {
    const o = opcoes[sel];
    if (!o) return;
    pedidoRota++; carregando = false;          // o que ainda estiver chegando das alternativas não mexe mais na tela
    rota = Object.assign({}, o, { destino, acumulado: medir(o.pontos), i: 0, desde: 0, naFalha: '', ditas: {}, avisados: {} });
    seguindo = true; radares = []; pistas = []; fora = []; quadro.m = null; if (fixo) fixo.m = null;
    prepararVia(rota);
    falar('Vamos. ' + (o.nome.indexOf('Atalho') === 0 ? 'Na contramão, desça e empurre. ' : ''), 'manobra');
    ir('nav');
  }
  async function prepararVia(r) {
    buscarVia(r);
    if (!r.limites) await limitesDaRota(r);
    if (rota !== r) return;
    pintar(); prepararAlertas(r);
  }
  function encerrar() { pedidoRota++; rota = null; destino = null; parada = null; opcoes = []; radares = []; pistas = []; radarEm = null; fora = []; quadro.m = null; seguindo = true; pintar(); ir(noMapa ? 'nav' : 'inicio'); }

  /* diagnóstico do desvio, para copiar nos Ajustes */
  let diario = ler('meedrive.log', []);
  function anotar(txt) { diario = diario.concat(new Date().toLocaleTimeString('pt-BR') + ' ' + txt).slice(-300); gravar('meedrive.log', diario); }
  /* fora da rota: distância acima do limiar (15 a 40 m, conforme a precisão), em pelo menos 2 registros
     e por 5 s ou 80 m; muito longe, na hora. Rumo igual não impede: é o caso da via paralela */
  let fora = [], recalculando = false, ultimaTentativa = 0, pedidoAtual = null, latencia = 500;
  function conferirDesvio(d, p) {
    const limiar = Math.max(s.v === 'a pé' ? 25 : 15, Math.min(40, eu.acc || 15));
    if ((eu.acc || 0) > 50 || d <= limiar) {
      if (rota.desvio && d <= limiar) { rota.desvio = false; rota.naFalha = ''; anotar('voltou à rota'); pintar(); }
      fora = []; return false;
    }
    const ultimo = fora[fora.length - 1];
    if (ultimo && ultimo.p[0] === p[0] && ultimo.p[1] === p[1]) return !!rota.desvio;      // mesmo registro de GPS
    fora.push({ t: Date.now(), p, d });
    const andou = metros(fora[0].p, p), seg = (Date.now() - fora[0].t) / 1000;
    if (fora.length >= 3 && seg >= 1.8 || fora.length >= 2 && (d > 2 * limiar + 10 || andou >= 80)) {
      if (!rota.desvio) { rota.desvio = true; anotar(`desvio: ${Math.round(d)} m da rota (limiar ${Math.round(limiar)}, precisão ${Math.round(eu.acc || 0)}), ${fora.length} registros, ${Math.round(andou)} m, ${Math.round(seg)} s`); pintar(); }
      if (Date.now() - ultimaTentativa > (recalculando ? 4000 : rota.naFalha ? 8000 : 2000)) refazer();
    }
    return !!rota.desvio;
  }
  /** recalcula; numa rota aprendida, leva de volta ao trajeto gravado */
  async function refazer() {
    const r = rota;
    if (!r) return;
    if (pedidoAtual) pedidoAtual.abort();            // o pedido velho não interessa mais
    const meu = window.AbortController ? new AbortController() : null;
    pedidoAtual = meu; recalculando = true; ultimaTentativa = Date.now(); r.naFalha = '';
    const t0 = Date.now(), tDesvio = fora.length ? fora[0].t : t0; let tResposta = t0; desenha();
    try {
      let nova;
      if (r.aprendida) {
        const g = r.variacao.pontos, p = [eu.lon, eu.lat];
        let perto = 0, menor = 1e12;
        g.forEach((x, k) => { const d = metros(p, x); if (d < menor) { menor = d; perto = k; } });
        const acum = medir(g);
        let alvo = perto;
        while (alvo < g.length - 1 && acum[alvo] - acum[perto] < 400) alvo++;
        const ida = montar((await valhalla('route', Object.assign({ locations: [partida(), { lon: g[alvo][0], lat: g[alvo][1] }] }, custo()))).trip);
        nova = { pontos: ida.pontos.concat(g.slice(alvo)), manobras: ida.manobras.filter(m => m.type < 4 || m.type > 6).concat(r.variacao.manobras
          .filter(m => m.begin_shape_index >= alvo).map(m => Object.assign({}, m, { begin_shape_index: m.begin_shape_index - alvo + ida.pontos.length }))) };
      } else {
        const meio = parada ? [{ lat: parada.lat, lon: parada.lon }] : [];
        const resposta = await valhalla('route', Object.assign({ locations: [partidaPrevista()].concat(meio, [{ lat: r.destino.lat, lon: r.destino.lon }]) }, custo()), false, meu);
        tResposta = Date.now(); latencia = tResposta - t0;
        if (!resposta.trip) throw new Error('resposta vazia');
        nova = montar(resposta.trip);
      }
      if (rota !== r || pedidoAtual !== meu) return;
      Object.assign(r, nova, { acumulado: medir(nova.pontos), i: 0, ditas: {}, desvio: false, limites: null, alertas: [] });
      fora = []; quadro.m = null; if (fixo) fixo.m = null;
      pintar();
      const tProcesso = Date.now();
      requestAnimationFrame(() => anotar(`rota nova. tempos em ms: confirmar desvio ${t0 - tDesvio}, servidor ${tResposta - t0}, processar ${tProcesso - tResposta}, desenhar ${Date.now() - tProcesso}`));
      setTimeout(() => prepararVia(r), 50);       // faixas, limites, pedágio e alertas vêm depois falar('Rota recalculada', 'manobra');
    } catch (e) {
      if (rota === r && pedidoAtual === meu) { r.naFalha = e.message || 'erro'; anotar('falha ao recalcular: ' + r.naFalha); }
    } finally { if (pedidoAtual === meu) { recalculando = false; pedidoAtual = null; desenha(); } }
  }

  // ---------- radares e faixas do caminho (OpenStreetMap) ----------
  /* o pedido sai pelo nativo: sem bloqueio de CORS e com o app identificado. No navegador de teste, fetch. */
  const esperando = {};
  let pedidos = 0;
  window.httpFim = (id, status, texto) => { const f = esperando[id]; delete esperando[id]; if (f) f({ status, texto }); };
  function http(url, corpo) {
    if (N && N.http) return new Promise(ok => { const id = ++pedidos; esperando[id] = ok; N.http(id, url, corpo || ''); });
    return fetch(url, corpo ? { method: 'POST', body: corpo, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } : {})
      .then(async r => ({ status: r.status, texto: await r.text() }), e => ({ status: 0, texto: String(e) }));
  }
  /* servidores públicos caem e lotam: tenta o próximo, e nunca devolve falha como lista vazia */
  const ESPELHOS = ['https://overpass.openstreetmap.fr/api/interpreter', OVER, 'https://overpass.private.coffee/api/interpreter'];
  async function overpass(consulta) {
    const falhas = [];
    for (const url of ESPELHOS) {
      const r = await http(url, 'data=' + encodeURIComponent(consulta));
      let j = null;
      if (r.status === 200) try { j = JSON.parse(r.texto); } catch (e) { /* página de erro com status 200 */ }
      if (j && j.elements && !/error|timed out/i.test(j.remark || '')) return j.elements;
      falhas.push(url.split('/')[2] + ' ' + (r.status || 'sem conexão'));
    }
    console.error('overpass: ' + falhas.join(', '));
    throw new Error(falhas.join(', '));
  }
  async function buscarVia(r) {
    if (!motor()) return;
    const passo = Math.max(1, Math.ceil(r.pontos.length / 100));
    const linha = r.pontos.filter((x, k) => !(k % passo) || k === r.pontos.length - 1).map(p => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(',');
    try {
      const e = await overpass(`[out:json][timeout:25];(node[highway=speed_camera](around:40,${linha});way[highway]["turn:lanes"](around:15,${linha});way[highway]["turn:lanes:forward"](around:15,${linha});way[highway][lanes](around:15,${linha}););out tags geom;`);
      if (rota !== r) return;
      radares = semRepetir(e.filter(x => x.type === 'node'), r);
      pistas = e.filter(x => x.type === 'way' && x.geometry);
      pintar();
    } catch (erro) { /* sem radares e faixas desta vez */ }
  }
  /** faixas da via que chega à manobra: a direção de cada uma (turn:lanes) ou, se o mapa não tiver, só quantas são */
  function faixasAte(k) {
    const P = rota.pontos;
    if (k < 1) return null;
    let j = k - 1;
    while (j > 0 && rota.acumulado[k] - rota.acumulado[j] < 40) j--;
    const p = P[j], rumo = azimute(P[j], P[Math.min(j + 1, k)]);
    let quantas = 0, perto = 15;
    for (const w of pistas) {
      const g = w.geometry, t = w.tags;
      for (let n = 1; n < g.length; n++) {
        const a = [g[n - 1].lon, g[n - 1].lat], b = [g[n].lon, g[n].lat], longe = noTrecho(p, a, b).d;
        if (longe > 15) continue;
        const d = difere(azimute(a, b), rumo), mao = t.oneway === 'yes' || t.highway === 'motorway';
        const sentido = d < 40 ? 'forward' : d > 140 && !mao ? 'backward' : '';
        if (!sentido) continue;
        const v = t['turn:lanes:' + sentido] || (sentido === 'forward' && t['turn:lanes']);
        if (v) return { setas: v.split('|') };
        const total = +t['lanes:' + sentido] || (mao ? +t.lanes : Math.floor(t.lanes / 2)) || 0;
        if (longe <= perto) { perto = longe; quantas = total; }
      }
    }
    return quantas > 1 && quantas < 7 ? { quantas } : null;
  }
  /* setas desenhadas, uma caixinha por faixa; faixa com duas direções sobrepõe as duas */
  const SETA = { through: 'M12 21V4M7 9l5-5 5 5', left: 'M17 21v-8a4 4 0 00-4-4H5M9 5L5 9l4 4', right: 'M7 21v-8a4 4 0 014-4h8M15 5l4 4-4 4',
    slight_left: 'M16 21v-8L8 5M8 11V5h6', slight_right: 'M8 21v-8l8-8M10 5h6v6', reverse: 'M17 21V9a5 5 0 00-10 0v8M3 13l4 4 4-4' };
  const caixa = (dirs, ok) => `<i class="${ok ? 'ok' : ''}"><svg viewBox="0 0 24 24">${dirs.map(d => `<path d="${SETA[d.replace('sharp_', '').replace('merge_to_', 'slight_')] || SETA.through}"/>`).join('')}</svg></i>`;
  function faixas(k, tipo) {
    const f = faixasAte(k);
    if (!f) return '';
    const lado = tipo >= 9 && tipo <= 12 || tipo === 18 || tipo === 20 || tipo === 23 ? 'right' : tipo >= 13 && tipo <= 16 || tipo === 19 || tipo === 21 || tipo === 24 ? 'left' : 'through';
    if (f.quantas) {
      // sem a direção de cada faixa no mapa: deduz pela manobra (a do lado certo vira, as outras seguem)
      if (lado === 'through') return '';
      const boa = lado === 'left' ? 0 : f.quantas - 1;
      const dir = tipo === 10 || tipo === 11 || tipo === 14 || tipo === 15 ? lado : 'slight_' + lado;
      return '<div class="faixas">' + Array.from({ length: f.quantas }, (x, n) => caixa([n === boa ? dir : 'through'], n === boa)).join('') + '</div>';
    }
    return '<div class="faixas">' + f.setas.map(x => {
      const dirs = (x || 'through').split(';').map(d => d === 'none' || !d ? 'through' : d);
      return caixa(dirs, dirs.some(d => lado === 'through' ? d === 'through' : d.indexOf(lado) >= 0));
    }).join('') + '</div>';
  }
  function semRepetir(nos, r) {
    const lista = [];
    nos.forEach(x => {
      const p = [x.lon, x.lat], t = x.tags || {}, dir = parseFloat(t.direction);
      if (r && !isNaN(dir)) {                       // fiscaliza o outro sentido: não interessa
        let k = 0, menor = 1e12;
        for (let n = 0; n < r.pontos.length - 1; n++) { const d = noTrecho(p, r.pontos[n], r.pontos[n + 1]).d; if (d < menor) { menor = d; k = n; } }
        if (difere(azimute(r.pontos[k], r.pontos[k + 1]), dir) < 60) return;   // câmera virada a favor olha para quem vem
      }
      if (!lista.some(y => metros(y.p, p) < 80)) lista.push({ p, limite: parseInt(t.maxspeed, 10) || 0 });
    });
    return lista;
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
      radares = semRepetir(e);
      pintar();
    } catch (erro) { /* tenta de novo depois */ }
  }
  function avisarRadar() {
    const radar = radarAFrente();
    if (s.alertas.Radar && radar && radar.d < 450 && !radar.r.dito) { radar.r.dito = true; falar('Radar à frente' + (radar.r.limite ? ', limite ' + radar.r.limite : ''), 'alerta'); }
  }

  // ---------- alertas: só com dado real (limites, desenho da via e altitude) ----------
  async function prepararAlertas(r) {
    r.alertas = [];
    if (!motor()) return;
    pedagiosDa(r.pontos).forEach(q => r.alertas.push({ tipo: 'Pedágio', m: q.m, ate: q.m, antes: 1200, peso: .5, praca: q.x, texto: (q.x.ff ? 'Free flow' : 'Pedágio') + ' · ' + precoPraca(q.x) }));
    const A = r.acumulado, total = A[A.length - 1], L = r.limites || [];
    let antes = 0;
    L.forEach((v, k) => {
      if (!v) return;
      if (antes && (antes - v >= 30 || antes >= 60 && v <= antes * .7)) {
        let j = k;
        while (j < L.length - 1 && (!L[j + 1] || L[j + 1] === v)) j++;
        if (A[j] - A[k] >= 250 && !r.alertas.some(a => a.texto === 'Reduza para ' + v && A[k] - a.m < 3000)) r.alertas.push({ tipo: 'Redução', m: A[k], ate: A[k], texto: 'Reduza para ' + v, peso: 0 });
      }
      antes = v;
    });
    // curvas: muito giro e para os dois lados em 500 m, longe de conversões e em via de 60 ou mais
    const pos = m => { let k = 0; while (k < A.length - 2 && A[k + 1] < m) k++; const f = (m - A[k]) / (A[k + 1] - A[k] || 1); return [r.pontos[k][0] + (r.pontos[k + 1][0] - r.pontos[k][0]) * f, r.pontos[k][1] + (r.pontos[k + 1][1] - r.pontos[k][1]) * f, k]; };
    const pts = []; for (let m = 0; m < total; m += 30) pts.push(pos(m));
    const giros = pts.map((p, k) => k && k < pts.length - 1 ? volta(azimute(pts[k - 1], p), azimute(p, pts[k + 1])) : 0);
    const esquinas = r.manobras.map(m => A[m.begin_shape_index]);
    let fim = -1e9;
    for (let k = 0; k + 16 < giros.length; k++) {
      const m = k * 30, trecho = giros.slice(k, k + 16);
      if (m < fim || (L[pts[k][2]] > 0 && L[pts[k][2]] < 50) || esquinas.some(e => e > m - 100 && e < m + 580)) continue;
      let soma = 0, trocas = 0, lado = 0;
      trecho.forEach(g => { if (Math.abs(g) < 6) return; soma += Math.abs(g); const l = g > 0 ? 1 : -1; if (lado && l !== lado) trocas++; lado = l; });
      if (soma >= 190 && trocas >= 2) { r.alertas.push({ tipo: 'Curvas', m, ate: m + 480, texto: 'Curvas sinuosas', peso: 1 }); fim = m + 1500; }
    }
    // serra: subida ou descida de 5% ou mais por pelo menos 1,5 km
    try {
      const passo = Math.max(1, Math.ceil(r.pontos.length / 1500));
      const h = await valhalla('height', { range: true, resample_distance: 200, shape: r.pontos.filter((x, k) => !(k % passo) || k === r.pontos.length - 1).map(p => ({ lon: p[0], lat: p[1] })) }, true);
      const R = h.range_height || [];
      for (let k = 0, j = 0; k < R.length; k++) {
        while (j < R.length - 1 && R[j][0] - R[k][0] < 1500) j++;
        const d = R[j][0] - R[k][0], dif = R[j][1] - R[k][1];
        const tunel = (r.obras || []).some(n => A[n] > R[k][0] - 1000 && A[n] < R[j][0] + 1000);
        if (!tunel && d >= 1500 && Math.abs(dif) / d >= .05 && R[k][1] != null) {
          r.alertas.push({ tipo: 'Serra', m: R[k][0], ate: R[j][0], texto: dif > 0 ? 'Serra: subida' : 'Serra: descida', peso: 2 });
          while (k < R.length - 1 && R[k][0] < R[j][0] + 4000) k++;
        }
      }
    } catch (e) { /* sem altitude: sem aviso de serra */ }
  }
  /** um alerta por vez: redução antes de curva e de serra */
  function alertaAtual() {
    if (!rota || !rota.alertas || rota.andou === undefined) return null;
    const antes = Math.max(300, (fixo ? fixo.vel / 3.6 : 0) * 15);
    return rota.alertas.filter(a => s.alertas[a.tipo] && a.m - rota.andou < (a.antes || antes) && a.m - rota.andou > -60).sort((a, b) => a.peso - b.peso || a.m - b.m)[0] || null;
  }

  // ---------- categorias: ordenadas pelo desvio ----------
  const CATS = {
    Postos: ['posto', 'amenity=fuel', 'Posto sem nome'], Eletropostos: ['raio', 'amenity=charging_station', 'Eletroposto sem nome'],
    Comida: ['comida', 'amenity~"^(restaurant|fast_food|cafe)$"', 'Lugar para comer sem nome'], Estacionar: ['p', 'amenity=parking', 'Estacionamento sem nome']
  };
  const cache = {};
  let estadoCat = '';
  async function procurar(cat) {
    categoria = cat; achados = []; q = ''; sugeridos = []; aviso = '';
    const pedido = ++pedidoCat;
    if (!eu || eu.idade > 60) { estadoCat = 'gps'; return ir('destinos'); }
    estadoCat = 'carregando'; ir('destinos');
    const para = rota ? rota.destino : null;
    const resto = rota ? rota.pontos.slice(rota.i) : [];
    const passo = Math.max(1, Math.ceil(resto.length / 60));
    const linha = resto.filter((x, k) => !(k % passo) || k === resto.length - 1).map(p => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(',');
    const chave = [cat, s.v, eu.lat.toFixed(3), eu.lon.toFixed(3), para ? para.nome : ''].join('|');
    let itens;
    try {
      if (cache[chave] && Date.now() - cache[chave].quando < 120000) itens = cache[chave].itens;
      else {
        const raios = linha ? [300, 800, 2000] : [2000, 5000, 10000];
        for (const raio of raios) {
          const onde = linha ? linha : eu.lat.toFixed(5) + ',' + eu.lon.toFixed(5);
          itens = (await overpass(`[out:json][timeout:15];nwr[${CATS[cat][1]}](around:${raio},${onde});out center 300;`))
            .map(x => ({ nome: (x.tags && (x.tags.name || x.tags.brand || x.tags.operator)) || CATS[cat][2], lat: x.lat || (x.center && x.center.lat), lon: x.lon || (x.center && x.center.lon) }))
            .filter(x => x.lat && x.lon);
          if (pedido !== pedidoCat) return;
          if (itens.length >= 4) break;
        }
        const longe = x => metros([eu.lon, eu.lat], [x.lon, x.lat]);
        itens = itens.sort((a, b) => longe(a) - longe(b)).slice(0, 9);   // o servidor de tempos aceita no máximo 100 pares (10 origens × 10 destinos)
        if (itens.length) try {
          const locais = itens.map(x => ({ lat: x.lat, lon: x.lon })), fim = para ? [{ lat: para.lat, lon: para.lon }] : [];
          const t = (await valhalla('sources_to_targets', Object.assign({ sources: [{ lat: eu.lat, lon: eu.lon }].concat(locais), targets: locais.concat(fim) }, custo()))).sources_to_targets;
          const tempo = (a, c) => t[a] && t[a][c] && t[a][c].time != null ? t[a][c].time : Infinity, n = locais.length;
          itens.forEach((x, k) => { const d = para ? tempo(0, k) + tempo(k + 1, n) - tempo(0, n) : tempo(0, k); if (isFinite(d)) x.desvio = d; x.comDestino = !!para; });
          itens.sort((a, b) => (a.desvio === undefined ? 1e9 : a.desvio) - (b.desvio === undefined ? 1e9 : b.desvio));
        } catch (e) { /* sem tempos: fica a ordem por distância */ }
        itens = itens.slice(0, 6);
        cache[chave] = { quando: Date.now(), itens };
      }
      if (pedido !== pedidoCat) return;
      achados = itens; estadoCat = itens.length ? '' : 'vazio';
    } catch (e) { if (pedido !== pedidoCat) return; estadoCat = 'erro'; }
    desenha();
  }
  function telaCategoria() {
    if (estadoCat === 'carregando') return '<div class="msg"><i class="girando"></i>Buscando…</div>';
    if (estadoCat === 'erro' || estadoCat === 'gps') return `<div class="msg">${estadoCat === 'gps' ? 'Sem posição do GPS' : 'Os servidores de locais não responderam'}</div><button class="card op" data-a="cat:${categoria}" style="justify-content:center">Tentar de novo</button>`;
    if (estadoCat === 'vazio') return `<div class="msg">Nenhum resultado em até ${rota ? '2 km do caminho' : '10 km'}</div>`;
    return achados.map((x, k) => linha('local:' + k, x.nome, eu ? dist(metros([eu.lon, eu.lat], [x.lon, x.lat])) : '', x.desvio === undefined ? '' : `<em>${x.comDestino ? '+' : ''}${minutos(x.desvio)}</em>`)).join('');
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
  /* Autocomplete: Photon (nunca o Nominatim público, que proíbe uso a cada tecla). Vai só o texto e a posição
     arredondada, como viés. Procura em anéis: perto, região e, se faltar, Brasil inteiro. */
  const guardadas = {};
  let cancelar = null, tempos = [];
  const viesAtual = () => { if (mapa && !seguindo) { const c = mapa.getCenter(); return { lat: c.lat, lon: c.lng }; } return eu; };
  async function photon(texto, c, raio, sinal) {
    let url = `${CONFIG.photon}?limit=10&countrycode=BR&q=${encodeURIComponent(texto)}`;
    if (c) url += `&lat=${c.lat.toFixed(2)}&lon=${c.lon.toFixed(2)}&location_bias_scale=0.1&zoom=14`;
    if (c && raio) url += '&bbox=' + [c.lon - raio, c.lat - raio, c.lon + raio, c.lat + raio].map(x => x.toFixed(2)).join(',');
    const g = guardadas[url];
    if (g && Date.now() - g.quando < 300000) return g.r;
    const t = Date.now();
    const resp = await fetch(url, sinal ? { signal: sinal } : {});
    if (!resp.ok) throw new Error('busca ' + resp.status);
    const r = (await resp.json()).features.map(f => {
      const p = f.properties;
      return { rua: p.street || (p.type === 'street' ? p.name : ''), lugar: p.type === 'street' ? '' : p.name || '', num: p.housenumber || '',
        bairro: p.district || p.locality || '', cidade: p.city || p.county || p.state || '', lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
    });
    tempos = tempos.concat(Date.now() - t).slice(-20);
    guardadas[url] = { quando: Date.now(), r };
    return r;
  }
  async function emAneis(texto, c, sinal, serve) {
    let achou = [];
    for (const raio of c ? [.15, .6, 0] : [0]) {
      achou = achou.concat((await photon(texto, c, raio, sinal)).filter(serve));
      if (achou.length >= (raio === .15 ? 3 : 1)) break;
    }
    return achou;
  }
  const ABREV = { av: 'Avenida', r: 'Rua', estr: 'Estrada', est: 'Estrada', rod: 'Rodovia', 'pç': 'Praça', pc: 'Praça', trav: 'Travessa', tv: 'Travessa', al: 'Alameda' };
  const porExtenso = t => t.replace(/^\s*(av|r|estr|est|rod|pç|pc|trav|tv|al)(?:\.\s*|\s+)/i, (m, a) => ABREV[a.toLowerCase()] + ' ');
  /* cada palavra digitada é o começo de uma palavra do resultado, sem ligar para acento */
  const combina = (digitado, alvo) => { const b = simples(alvo).split(/[\s,.·-]+/); return miolo(digitado).every(w => b.some(x => x.indexOf(w) === 0)); };
  function locais(texto) {
    const e = separar(texto), alvo = e.rua || e.num;
    if (!alvo) return [];
    const serve = x => combina(alvo, x.nome + ' ' + (x.det || '')) && (!e.num || !e.rua || (' ' + x.nome + ' ' + (x.det || '')).indexOf(e.num) >= 0);
    return lugares.filter(l => l.lat && serve(l)).map(l => ({ nome: (l.id === 'casa' ? '⌂ ' : l.id === 'trab' ? '▣ ' : '★ ') + l.nome, det: l.det || '', lat: l.lat, lon: l.lon, fav: l.id, grupo: 0 }))
      .concat(recentes.filter(serve).map(r => ({ nome: '⟲ ' + r.nome, destino: r.nome, det: '', lat: r.lat, lon: r.lon, grupo: 0 })));
  }
  const longe = d => eu ? metros([eu.lon, eu.lat], [d.lon, d.lat]) : 0;
  const ordenar = l => l.sort((a, b) => a.grupo - b.grupo || longe(a) - longe(b));
  function arrumar(itens) {
    const vistos = [];
    return ordenar(itens).filter(d => {
      const rep = vistos.some(v => v.nome === d.nome && v.det === d.det) || vistos.some(v => v.nome === d.nome && metros([v.lon, v.lat], [d.lon, d.lat]) < 1500);
      if (!rep) vistos.push(d);
      return !rep;
    }).slice(0, 8);
  }
  function item(x, num) {
    const exato = !!num && x.num === num;
    const base = x.lugar || x.rua || x.cidade;
    const nome = num ? (x.lugar && exato ? x.lugar : (x.rua || base) + ', ' + num) : base + (x.num && !x.lugar ? ', ' + x.num : '');
    const det = [exato && x.lugar ? x.rua + ', ' + x.num : x.lugar ? x.rua : '', x.bairro, x.cidade].filter(Boolean).join(' · ');
    const d = { nome, det, lat: x.lat, lon: x.lon, rua: x.rua, exato, aprox: !!num && !exato };
    d.grupo = longe(d) > 50000 ? 3 : exato ? 1 : 2;
    return d;
  }
  /** só o número: endereços próximos que começam com ele (OpenStreetMap) */
  async function porNumero(num, c) {
    const chave = 'n' + num + c.lat.toFixed(3) + c.lon.toFixed(3), g = guardadas[chave];
    if (g && Date.now() - g.quando < 300000) return g.r;
    let e = [];
    for (const raio of [1500, 6000, 20000]) {
      e = await overpass(`[out:json][timeout:8];nwr["addr:housenumber"~"^${num}"]["addr:street"](around:${raio},${c.lat.toFixed(3)},${c.lon.toFixed(3)});out center 40;`);
      if (e.length) break;
    }
    const r = e.map(x => ({ rua: x.tags['addr:street'], lugar: x.tags.name || '', num: x.tags['addr:housenumber'], bairro: x.tags['addr:suburb'] || '', cidade: x.tags['addr:city'] || '',
      lat: x.lat || (x.center && x.center.lat), lon: x.lon || (x.center && x.center.lon) })).filter(x => x.lat);
    guardadas[chave] = { quando: Date.now(), r };
    return r;
  }
  async function buscar(texto) {
    const pedido = ++pedidoBusca;
    if (cancelar) cancelar.abort();
    cancelar = window.AbortController ? new AbortController() : null;
    const sinal = cancelar && cancelar.signal, c = viesAtual();
    const e = separar(texto), num = e.num, meus = locais(texto);
    const fim = lista => {
      if (pedido !== pedidoBusca) return false;
      sugeridos = arrumar(meus.concat(lista)); aviso = sugeridos.length ? '' : num && !e.rua ? `Sem número ${num} mapeado por perto. Digite o nome da rua` : 'Nada encontrado';
      mostrar(); return true;
    };
    try {
      let rua = porExtenso(e.rua), cidade = e.cidade, bairro = e.bairro;
      if (e.cep) {
        const r = await http('https://viacep.com.br/ws/' + e.cep.replace('-', '') + '/json/');
        const v = r.status === 200 ? JSON.parse(r.texto) : {};
        if (v.logradouro) { rua = v.logradouro; cidade = v.localidade; bairro = v.bairro; }
      }
      if (!rua && num) {
        if (!c) return fim([]);
        return fim((await porNumero(num, c)).map(x => {
          const d = { nome: x.rua + ', ' + x.num, det: [x.lugar, x.bairro, x.cidade].filter(Boolean).join(' · '), lat: x.lat, lon: x.lon, rua: x.rua, exato: x.num === num, aprox: false };
          d.grupo = d.exato ? 1 : 2;
          return d;
        }));
      }
      if (rua.length < 2) return fim([]);
      const consulta = [rua, bairro, cidade].filter(Boolean).join(' ');
      const serve = x => combina(rua, num ? x.rua : (x.lugar || '') + ' ' + x.rua);
      let brutos = await emAneis(consulta, c, sinal, serve);
      if (!brutos.length && consulta !== rua) brutos = await emAneis(rua, c, sinal, serve);
      const itens = brutos.map(x => item(x, num));
      if (!fim(itens)) return false;
      // com o número e a rua: procura a posição dele nas duas ruas mais próximas
      if (num) {
        await new Promise(ok => setTimeout(ok, 500));
        for (const d of sugeridos.filter(x => x.aprox && x.rua && x.grupo < 3).slice(0, 2)) {
          if (pedido !== pedidoBusca) return false;
          const chave = 'e' + d.rua + num + d.lat.toFixed(3);
          let p = guardadas[chave] ? guardadas[chave].r : undefined;
          if (p === undefined) { p = await estimar(d.rua, num, d.lat, d.lon); guardadas[chave] = { quando: Date.now(), r: p }; }
          if (p) Object.assign(d, { lat: p.lat, lon: p.lon, aprox: !p.exato, exato: p.exato, grupo: p.exato ? 1 : 2 });
        }
        if (pedido !== pedidoBusca) return false;
        ordenar(sugeridos); mostrar();
      }
      return true;
    } catch (erro) {
      if (pedido !== pedidoBusca) return false;
      if (erro.name === 'AbortError') return false;
      console.error(erro.message);
      if (!sugeridos.length) { sugeridos = meus; aviso = 'A busca não respondeu'; mostrar(); }
      return true;
    }
  }
  const mostrar = () => { const caixa = $('#sug'); if (caixa) caixa.innerHTML = lista(); };

  /** "Rua Nome, 123 - Bairro, Cidade", com ou sem CEP */
  function separar(texto) {
    const cep = (texto.match(/\b\d{5}-?\d{3}\b/) || [''])[0];
    let t = texto.replace(cep, ' ').replace(/\bcep\b:?/i, ' ').replace(/\s+/g, ' ').replace(/^[\s,\-–]+|[\s,\-–]+$/g, '');
    let antes = '';
    const ini = t.match(/^(\d{1,5})(?:\s*,\s*|\s+-\s+|\s+|$)(?!(?:de|do|da|dos|das)\b)(.*)$/i);
    if (ini) { antes = ini[1]; t = ini[2]; }
    const fixo = (t.match(/^(rua|r\.?|avenida|av\.?|travessa|estrada|estr\.?|rodovia|rod\.?|br|quadra)[\s-]+\d+(?=\D|$)/i) || [''])[0];   // "Rua 13": o número é o nome
    const cauda = t.slice(fixo.length);
    let m = cauda.match(/^(.*?)\s*(?:,\s*(?:n[º°o]?\.?\s*)?|\s+(?:n[º°]\.?\s*|n[úu]mero\s+)?)(\d{1,5})(?=\s*(?:[,\-–]|$))(.*)$/i)
      || cauda.match(/^(.*?\S)\s+(\d{1,5})\s+(?!(?:de|do|da|dos|das)\b)(\D+)$/i);
    let rua = t, num = '', resto = '';
    if (antes) m = null;
    if (m && (fixo + m[1]).trim()) { rua = (fixo + m[1]).trim(); num = m[2]; resto = m[3]; }
    else { const p = t.split(/\s*,\s*|\s+[-–]\s+/); rua = p[0]; resto = p.slice(1).join(','); }
    const partes = resto.split(/\s*,\s*|\s+[-–]\s+/).map(x => x.replace(/^[\s\-–]+|[\s\-–]+$/g, '')).filter(x => x && !/^[A-Za-z]{2}$/.test(x));
    if (antes) num = antes;
    return { rua, num, cep: cep.replace(/^(\d{5})-?/, '$1-'), bairro: partes.length > 1 ? partes[0] : '', cidade: partes.length ? partes[partes.length - 1] : '' };
  }
  /* "Avenida Paulista" não pode aceitar outra rua só porque o número bate ou o bairro se chama Paulista */
  const miolo = t => simples(t || '').replace(/[.,]/g, ' ').split(/\s+/).filter(w => w && !/^(rua|r|avenida|av|travessa|estrada|rodovia|alameda|praca|de|da|do|dos|das)$/.test(w));
  const mesmaRua = (digitada, achada) => { const b = miolo(achada); return miolo(digitada).every(w => b.indexOf(w) >= 0); };
  const pareceEndereco = t => { const e = separar(t); return !!(e.num || e.cep); };

  let ultimoNominatim = 0;
  async function nominatim(campos) {
    const falta = 1100 - (Date.now() - ultimoNominatim);           // regra do servidor: um pedido por segundo
    if (falta > 0) await new Promise(ok => setTimeout(ok, falta));
    ultimoNominatim = Date.now();
    const p = Object.assign({ format: 'jsonv2', addressdetails: 1, limit: 5, countrycodes: 'br', 'accept-language': 'pt-BR' }, campos);
    if (eu) p.viewbox = [eu.lon - .25, eu.lat + .25, eu.lon + .25, eu.lat - .25].map(x => x.toFixed(3)).join(',');
    const r = await http('https://nominatim.openstreetmap.org/search?' + Object.keys(p).filter(k => p[k]).map(k => k + '=' + encodeURIComponent(p[k])).join('&'));
    if (r.status !== 200) throw new Error('Nominatim ' + r.status);
    return JSON.parse(r.texto);
  }
  /** posição do número ao longo da rua, pelos números vizinhos já mapeados */
  async function estimar(rua, num, lat, lon) {
    const n = +num, perto = `(around:4000,${lat.toFixed(5)},${lon.toFixed(5)})`, via = rua.replace(/["\\]/g, '');
    const e = await overpass(`[out:json][timeout:15];(nwr["addr:housenumber"]["addr:street"="${via}"]${perto};way[highway]["name"="${via}"]${perto};);out geom;`);
    const casas = e.filter(x => x.tags && x.tags['addr:housenumber']).map(x => ({ n: parseInt(x.tags['addr:housenumber'], 10),
      lat: x.lat || (x.bounds && (x.bounds.minlat + x.bounds.maxlat) / 2), lon: x.lon || (x.bounds && (x.bounds.minlon + x.bounds.maxlon) / 2) })).filter(x => x.n && x.lat);
    const igual = casas.find(x => x.n === n);
    if (igual) return { lat: igual.lat, lon: igual.lon, exato: true };
    const antes = casas.filter(x => x.n < n).sort((a, b) => b.n - a.n)[0], depois = casas.filter(x => x.n > n).sort((a, b) => a.n - b.n)[0];
    let p = null;
    if (antes && depois) { const f = (n - antes.n) / (depois.n - antes.n); p = [antes.lon + (depois.lon - antes.lon) * f, antes.lat + (depois.lat - antes.lat) * f]; }
    else { const v = antes || depois; if (v && Math.abs(v.n - n) <= 60) p = [v.lon, v.lat]; }
    if (!p) return null;
    let melhor = { d: 1e9, p };                                     // encosta o ponto no traçado da rua
    e.filter(x => x.type === 'way' && x.geometry && x.tags && x.tags.highway).forEach(w => {
      for (let k = 1; k < w.geometry.length; k++) {
        const a = [w.geometry[k - 1].lon, w.geometry[k - 1].lat], b = [w.geometry[k].lon, w.geometry[k].lat], x = noTrecho(p, a, b);
        if (x.d < melhor.d) melhor = { d: x.d, p: [a[0] + (b[0] - a[0]) * x.t, a[1] + (b[1] - a[1]) * x.t] };
      }
    });
    return { lon: melhor.p[0], lat: melhor.p[1], exato: false, estimado: true };
  }
  async function buscarEndereco(texto) {
    const pedido = ++pedidoBusca, e = separar(texto);
    clearTimeout(espera);          // a sugestão automática atrasada não pode cancelar esta busca
    q = texto; sugeridos = []; aviso = 'Procurando o endereço…'; porEndereco = true; mostrar();
    try {
      if (e.cep) try {
        const r = await http('https://viacep.com.br/ws/' + e.cep.replace('-', '') + '/json/');
        const c = r.status === 200 ? JSON.parse(r.texto) : {};
        if (c.logradouro && (!e.rua || e.rua === e.cidade)) e.rua = c.logradouro;
        if (c.localidade) { e.cidade = c.localidade; e.bairro = e.bairro || c.bairro; e.uf = c.uf; }
      } catch (erro) { /* segue só com o que foi digitado */ }
      const tentativas = [];
      const est = rua => ({ street: rua, city: e.cidade, state: e.uf });
      if (e.rua) {
        if (e.num && e.cep) tentativas.push(Object.assign(est(e.num + ' ' + e.rua), { postalcode: e.cep }));
        if (e.num) tentativas.push(est(e.num + ' ' + e.rua));
        tentativas.push(est(e.rua));
        if (e.cidade) tentativas.push({ q: [e.rua, e.bairro, e.cidade].filter(Boolean).join(', ') }, { q: e.rua + ', ' + e.cidade });
        tentativas.push({ q: e.rua });
      }
      if (e.cep) tentativas.push({ postalcode: e.cep });
      let achou = [];
      for (const t of tentativas) {
        achou = (await nominatim(t)).filter(x => t.street === undefined && !t.q ? true : (x.address.road || x.category === 'highway') && (!e.rua || mesmaRua(e.rua, x.address.road || x.name)));
        if (pedido !== pedidoBusca) return false;
        if (achou.length) break;
      }
      const tem = (x, v) => v && simples(Object.values(x.address).join(' ')).indexOf(simples(v)) >= 0 ? 1 : 0;
      achou.sort((a, b) => tem(b, e.bairro) - tem(a, e.bairro));
      const vistos = {};
      const lista = [];
      for (const x of achou) {
        const a = x.address, rua = a.road || e.rua || a.postcode, bairro = a.suburb || a.neighbourhood || a.city_district || '', cidade = a.city || a.town || a.municipality || '';
        const exato = !!e.num && a.house_number === e.num;
        const chave = exato ? 'exato' : rua + bairro + cidade;
        if (vistos[chave] || lista.length >= 3) continue;
        vistos[chave] = true;
        const d = { nome: e.num ? rua + ', ' + e.num : rua, det: [bairro, cidade].filter(Boolean).join(' · '), lat: +x.lat, lon: +x.lon, aprox: !exato };
        if (!exato && e.num && a.road && lista.length < 2) try {
          const p = await estimar(a.road, e.num, d.lat, d.lon);
          if (p) Object.assign(d, { lat: p.lat, lon: p.lon, aprox: !p.exato });
        } catch (erro) { /* fica no meio da rua, marcado como aproximado */ }
        if (pedido !== pedidoBusca) return false;
        lista.push(d);
      }
      sugeridos = lista.sort((a, b) => a.aprox - b.aprox);
      aviso = sugeridos.length ? '' : 'Endereço não encontrado';
    } catch (erro) { if (pedido !== pedidoBusca) return false; console.error(erro.message); aviso = 'A busca de endereço não respondeu. Toque em buscar de novo'; }
    mostrar();
    return true;
  }
  function digitou(texto) {
    q = texto; categoria = null; porEndereco = false; pedidoBusca++;
    document.querySelectorAll('[data-a="opcoes"], .opc, .cats4').forEach(e => e.hidden = !!q);
    clearTimeout(espera);
    const t = q.trim();
    if (!t) { sugeridos = []; aviso = ''; return mostrar(); }
    const meus = locais(t);
    if (meus.length && !sugeridos.length) sugeridos = meus;          // favoritos e recentes aparecem na hora
    aviso = sugeridos.length ? '' : 'Buscando…';
    const e = separar(t);
    if (t.length >= 2 || e.num) espera = setTimeout(() => buscar(t), e.num && !e.rua ? 600 : 250);
    mostrar();
  }
  function usar(d) {
    if (d.fav && !salvando) return lugar(d.fav);
    if (d.destino) d = Object.assign({}, d, { nome: d.destino });
    if (salvando) {
      if (d.aprox) return ajustar(d);
      const l = lugares.find(x => x.id === salvando);
      Object.assign(l, { lat: d.lat, lon: d.lon, det: d.nome, var: [] });
      salvando = null; q = ''; sugeridos = []; salvar(); aviso = ''; return;
    }
    if (d.aprox && !travado()) return ajustar(d);
    abrirDestino({ nome: d.nome, lat: d.lat, lon: d.lon, aprox: d.aprox });
  }
  /** pino no centro do mapa: a pessoa arrasta até o lugar exato */
  function ajustar(d) {
    ajuste = { nome: d.nome, lat: d.lat, lon: d.lon }; rota = null; seguindo = false;
    ir('nav');
    centrarAjuste();
  }
  function centrarAjuste() { if (mapa && ajuste) mapa.jumpTo({ center: [ajuste.lon, ajuste.lat], zoom: 17, pitch: 0, bearing: 0 }); }
  function confirmarPino(guardar) {
    if (!ajuste || !mapa) return;
    const c = mapa.getCenter(), d = { nome: ajuste.nome, lat: c.lat, lon: c.lng };
    ajuste = null; seguindo = true; noMapa = false; mapa.setPitch(45);
    if (salvando) { const id = salvando; usar(d); ir('destinos'); return id; }
    if (guardar) { const novo = { id: 'l' + Date.now(), nome: d.nome.slice(0, 30), lat: d.lat, lon: d.lon, var: [] }; lugares.push(novo); salvar(); return abrirDestino(novo); }
    abrirDestino(d);
  }
  function lugar(id) {
    const l = lugares.find(x => x.id === id);
    if (!l) return;
    if (l.lat) return abrirDestino(l);
    salvando = id; categoria = null; q = ''; sugeridos = []; aviso = 'Definir ' + l.nome; ir('destinos');
  }
  async function entender(texto) {
    const t = simples(texto).replace(/^(ir|vamos|me leva|leva|navegar|rota)\s+((pra|para|ate|ao|a)\s+)?((o|a)\s+)?/, '');
    if (pareceEndereco(texto)) {
      categoria = null; ir('destinos');
      if (await buscarEndereco(texto.replace(/^\s*(ir|vamos|me leva|leva|navegar|rota)\s+((pra|para|at[eé]|ao|a)\s+)?((o|a)\s+)?/i, '')) && travado() && sugeridos.length) usar(sugeridos[0]);
      return;
    }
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
    if (categoria) return telaCategoria();
    const rows = () => sugeridos.map((d, k) => linha('sug:' + k, d.nome, [d.exato ? '✔ número exato' : d.aprox ? '⚠ número aproximado' : '', eu ? 'a ' + dist(longe(d)) : '', d.det].filter(Boolean).join(' · '))).join('');
    if (porEndereco && q.trim()) return msg + rows();
    if (q.trim() && !travado()) return msg + rows() + (pareceEndereco(q) && separar(q).rua ? linha('endereco', 'Busca completa do endereço', q.trim()) : '');
    return msg + lugares.filter(l => !travado() || l.id === 'casa' || l.id === 'trab').map(l => {
      const icone = l.id === 'casa' ? '⌂ ' : l.id === 'trab' ? '▣ ' : '★ ';
      if (editando === l.id && !travado()) return `<div class="par"><button data-a="aqui:${l.id}">Usar este local</button><button data-a="buscarpara:${l.id}">Buscar endereço</button>${l.id === 'casa' || l.id === 'trab' ? '' : `<button data-a="excluir:${l.id}">Excluir</button>`}</div>`;
      return `<div class="fav">${linha('lugar:' + l.id, icone + l.nome, l.lat ? l.det || '' : 'definir')}${travado() ? '' : `<button class="ed" data-a="ed:${l.id}" aria-label="Editar">✎</button>`}</div>`;
    }).join('') + (travado() || !recentes.length ? '' : '<div class="sec">Recentes</div>' + recentes.map((r, k) =>
      `<div class="fav">${linha('recente:' + k, r.nome, eu ? dist(metros([eu.lon, eu.lat], [r.lon, r.lat])) : '')}<button class="ed" data-a="apagarrecente:${k}" aria-label="Apagar ${esc(r.nome)}">✕</button></div>`).join(''));
  }
  const telaDestinos = () => `<div class="tela">
    <div class="busca"><button class="redondo" data-a="voltarnav" aria-label="Voltar">${i('volta')}</button>${travado() ? '<button class="card op" data-a="digitar" style="flex:1;min-width:0">Digitar (passageiro)</button>' : `<input id="q" placeholder="Para onde?" autocomplete="off" enterkeyhint="search" value="${esc(q)}">`}<button class="mic" data-a="voz" aria-label="Falar destino">${i('mic')}</button></div>
    <div class="cats4" ${q ? 'hidden' : ''}>${Object.keys(CATS).filter(c => c !== ((s.comb[s.v] || (s.v === 'patinete' ? 'Elétrico' : '')) === 'Elétrico' ? 'Postos' : s.comb[s.v] === 'Híbrido' ? '' : s.comb[s.v] ? 'Eletropostos' : '')).map(c => b('cat:' + c, CATS[c][0], c, 'grande ' + (categoria === c ? 'on' : ''))).join('')}</div>
    <div class="lista" id="sug">${lista()}</div>
    ${travado() || q || categoria || rota ? '' : `<button class="card op" data-a="opcoes">Opções de rota<span>${s.modo}</span></button>`}
    ${opc && !travado() ? `<div class="opc">${['Tradicional', 'Mais rápida', 'Mais curta'].map(m => `<button class="${s.modo === m ? 'on' : ''}" data-a="modo:${m}">${m}</button>`).join('')}</div>` : ''}
    ${inicio()}</div>`;
  const hora = t => new Date(Date.now() + t * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  function telaRotas() {
    const salvo = destino && lugares.some(l => l.id === destino.id), o = opcoes[sel];
    const rapida = Math.min.apply(null, opcoes.map(x => x.tempo));
    const linhaMotivo = (x, k) => {
      if (x.forcada) return 'Tradicional, com pedágio';
      if (x.atalho) return 'Atalho · passa por ruas locais';
      const mais = x.tempo - rapida < 60 ? '' : '+' + minutos(x.tempo - rapida);
      if (k === 0 && x.motivo) return 'Recomendada · ' + x.motivo;
      return [mais, motor() && !(x.pedagios || []).length && !x.pedagio ? 'sem pedágio' : ''].filter(Boolean).join(' · ');
    };
    const cartoes = opcoes.map((x, k) => `<button class="card alt ${k === sel ? 'on' : ''}" data-a="sel:${k}">
      <span class="t"><b>${minutos(x.tempo)}</b>${motor() ? `<u>${textoPedagio(x)}</u>` : ''}<s>${dist(x.metros)}</s></span>
      <strong>${x.variacao && x.variacao.fixa ? '📌 ' : ''}${x.vias && x.vias.length ? 'Por ' + esc(x.vias.map(curto).join(', ')) : carregando ? '…' : esc(x.nome)}</strong>
      <small>${[linhaMotivo(x, k), 'chega ' + hora(x.tempo), x.aprendida ? 'aprendida' : ''].filter(Boolean).join(' · ')}</small></button>`).join('');
    const vazio = carregando ? '<div class="card alt vazio"><i class="girando"></i></div>'.repeat(Math.max(0, (opcoes.length ? 2 : 3) - opcoes.length)) : '';
    return `<div class="escolha"><div class="topo"><button class="redondo" data-a="ir:destinos" aria-label="Voltar">${i('volta')}</button><h1>${esc(destino ? destino.nome.slice(0, 16) : 'Rotas')}</h1>${!destino || salvo || travado() ? '<span style="width:56px"></span>' : '<button class="redondo" data-a="salvar" aria-label="Salvar local">★</button>'}</div>
    ${aviso ? `<div class="msg">${esc(aviso)}</div>` : ''}${destino && destino.aprox ? '<button class="card op" data-a="ajustar">⚠ Posição aproximada<span>Ajustar pino</span></button>' : ''}<div class="lista">${cartoes}${vazio}
    ${o && o.aprendida && !travado() ? `<div class="par"><button data-a="fixar">${o.variacao.fixa ? 'Desafixar' : 'Fixar'}</button><button data-a="apagar">Apagar</button></div>` : ''}</div>
    <div class="par"><button data-a="depois">Sair depois</button>${opcoes.length ? '<button class="cta" data-a="iniciar">Ir agora</button>' : ''}</div></div>`;
  }
  function botaoEvitar() {
    if (!motor()) return '';
    const n = ['pedágio', 'rodovia', 'balsa'];
    return `<div class="evitar"><button data-a="abrirevitar" class="${n.some(x => s.pref[s.v]['Evitar ' + x]) ? 'on' : ''}">Evitar</button>${evitando ? n.map(x => `<button data-a="ev:Evitar ${x}" class="${s.pref[s.v]['Evitar ' + x] ? 'on' : ''}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('') : ''}</div>`;
  }
  const GIRO = { 9: 45, 10: 90, 11: 135, 12: 180, 13: 180, 14: -135, 15: -90, 16: -45, 18: 45, 19: -45, 20: 45, 21: -45, 23: 30, 24: -30 };
  const flecha = tipo => `<svg viewBox="0 0 24 24" style="transform:rotate(${GIRO[tipo] || 0}deg)"><path d="M12 21V4M5 11l7-7 7 7"/></svg>`;
  const resumo = () => rota && rota.prox ? `<button class="card manobra" data-a="ir:nav">${flecha(rota.prox.type)}<div><b>${dist(rota.ate)}</b><span>${esc(rota.prox.rua)}</span></div></button>` : '';
  const pintado = {};
  const por = (id, html) => { if (pintado[id] !== html) $(id).innerHTML = pintado[id] = html; };
  const velocidade = () => !eu || eu.idade > 6 ? null : Math.round(suave);
  const manobraPerto = () => !!(rota && rota.ate !== undefined && rota.ate < Math.max(250, (fixo ? fixo.vel / 3.6 : 0) * 14));
  function painel() {
    if (mapa) mapa.getContainer().classList.toggle('longe', mapa.getZoom() < 13);
    atualizarPostos();
    atualizarPedagios();
    if (s.tela === 'rotas') { por('#n-topo', botaoEvitar()); por('#n-lado', ''); por('#n-baixo', telaRotas()); return; }
    if (ajuste) {
      por('#n-topo', '<div class="card ajuste">⚠ Posição aproximada<small>Arraste o mapa até o lugar certo</small></div><div class="pino"></div>');
      por('#n-lado', '');
      por('#n-baixo', `<button class="cta" data-a="pino">Usar este ponto</button><div class="card eta"><button class="para" data-a="pino:salvar">★ Usar e salvar</button><button class="quad x" data-a="ir:destinos" aria-label="Voltar">${i('volta')}</button></div>`);
      return;
    }
    const semGps = rota && (!eu || eu.idade > 8);
    por('#n-topo', !rota ? '' : rota.naFalha ? `<button class="card manobra col" data-a="recalcular"><div><div><b>Sem rota nova</b><span>${esc(rota.naFalha)} · tocar para tentar de novo</span></div></div></button>`
      : rota.desvio ? '<div class="card manobra col"><div><i class="girando"></i><div><b>Recalculando…</b></div></div></div>'
      : rota.prox ? `<div class="card manobra col"><div>${flecha(rota.prox.type)}<div><b>${dist(rota.ate)}</b><span>${esc(rota.prox.rua)}</span></div></div>${motor() && rota.ate < 500 ? faixas(rota.prox.indice, rota.prox.type) : ''}</div>` : '');
    const radar = s.alertas.Radar ? radarAFrente() : null, v = velocidade(), al = radar ? null : alertaAtual() || pedagioLivre();
    por('#n-lado', `<div class="card pil velocimetro ${v !== null && limite && v > limite + s.tol ? 'acima' : ''}"><i class="placa">${limite || '—'}</i><div><b>${v === null ? '--' : v}</b>${v === null ? 'sem GPS' : 'km/h'}</div></div>${radar ? `<div class="card pil radar">${CAMERA}<span>Radar${radar.r.limite ? ' ' + radar.r.limite : ''}<br>${dist(radar.d)}</span></div>` : ''}${al ? `<div class="card pil alerta">⚠<span>${al.texto}${al.falta ? '<br>' + dist(al.falta) : al.m > rota.andou + 30 ? '<br>' + dist(al.m - rota.andou) : ''}</span></div>` : ''}${avisoFF && Date.now() < avisoFF.ate ? `<div class="card pil alerta"><span>${avisoFF.texto}</span></div>` : ''}${semGps ? '<div class="card pil alerta">⚠<span>Sem GPS<br>posição estimada</span></div>' : ''}<button class="card redondinho" data-a="voz" aria-label="Comando de voz">${i('mic')}</button>${s.tocador && s.musica ? `<button class="card redondinho musicaico ${s.player ? 'on' : ''} ${manobraPerto() ? 'apagado' : ''}" data-a="player" aria-label="Música">${i('nota')}</button>` : ''}${s.upd && s.upd.fase === 'baixando' ? `<div class="card pil baixa">⬇ ${s.upd.total ? Math.floor(s.upd.baixado * 100 / s.upd.total) + '%' : '…'}</div>` : ''}${seguindo ? '' : `<button class="card redondinho" data-a="centralizar" aria-label="Centralizar">${MIRA}</button>`}`);
    // música: só um ícone; o player abre por cima do mapa e recolhe sozinho perto de manobra
    const perto = manobraPerto(), temMusica = s.tocador && s.musica;
    if (!temMusica || perto) s.player = false;
    const m = s.musica;
    const toca = s.player ? `<div class="card player"><header>${capa(m)}<div><b>${esc(m.titulo)}</b><span>${esc([m.artista, m.fonte].filter(Boolean).join(' · '))}</span></div><button data-a="player" aria-label="Recolher"><i>›</i></button></header>
      <div><button data-a="midia:ant" aria-label="Voltar música">${i('ant')}</button><button class="play" data-a="midia:toca" aria-label="Tocar ou pausar">${i(m.tocando ? 'pausa' : 'play')}</button><button data-a="midia:prox" aria-label="Passar música">${i('prox')}</button></div></div>` : '';
    const resta = rota ? rota.resta || rota.tempo : 0, parado = rota && (rota.desvio || rota.naFalha);
    const sair = `<button class="quad x" data-a="ir:inicio" aria-label="Tela inicial">${i('casa')}</button>`;
    por('#n-baixo', cartaoPraca() + cartaoPosto() + toca + (parada ? `<button class="card op" data-a="semparada">● ${esc(parada.nome)}<span>✕</span></button>` : '') + (rota
      ? `<div class="card eta"><b>${parado ? '--:--' : hora(resta)}</b><span>${parado ? '' : minutos(resta) + ' · ' + dist(rota.falta || rota.metros)}</span><button class="quad x" data-a="ir:destinos" aria-label="Parada">＋</button>${rota.aprendida ? '<button class="quad x" data-a="ponto" aria-label="Salvar ponto">●</button>' : ''}${sair}<button class="quad" data-a="parar" aria-label="Encerrar">${i('x')}</button></div>`
      : `<div class="card eta"><button class="para" data-a="${travado() ? 'ir:destinos' : 'digitar'}">${i('ir')}${esc(s.local || (!eu ? 'Procurando local…' : aviso || 'Para onde?'))}</button>${sair}</div>`));
  }
  /* acima do limite (com a tolerância dos Ajustes): destaca e, se ligado, apita */
  let suave = 0, apitou = 0, estourado = false;
  function vigiar() {
    const v = velocidade();
    if (v === null || !limite) { estourado = false; return; }
    if (v > limite + s.tol) {
      if (!estourado && s.bipe && Date.now() - apitou > 15000 && N && N.bipe) { apitou = Date.now(); N.bipe(); }
      estourado = true;
    } else if (v < limite + s.tol - 2) estourado = false;
  }
  /** limites legais (maxspeed do OpenStreetMap) da rota inteira; trecho sem dado fica vazio */
  async function limitesDaRota(r) {
    try {
      const t = await valhalla('trace_attributes', { shape: r.pontos.map(p => ({ lon: p[0], lat: p[1] })), costing: 'auto', shape_match: 'walk_or_snap',
        filters: { attributes: ['edge.speed_limit', 'edge.begin_shape_index', 'edge.end_shape_index'], action: 'include' } }, true);
      const l = [];
      (t.edges || []).forEach(a => { const v = a.speed_limit > 0 && a.speed_limit < 200 ? Math.round(a.speed_limit) : 0; for (let k = a.begin_shape_index; k <= a.end_shape_index; k++) l[k] = v; });
      r.limites = t.edges ? l : null;
    } catch (e) { r.limites = null; }
  }

  // ---------- guia ----------
  function guiar() {
    const p = [eu.lon, eu.lat], L = rota.pontos;
    const achar = (de, ate) => { let m = { d: 1e9, i: 0, t: 0 }; for (let k = Math.max(0, de); k < Math.min(L.length - 1, ate); k++) { const x = noTrecho(p, L[k], L[k + 1]); if (x.d < m.d) m = { d: x.d, i: k, t: x.t }; } return m; };
    let aqui = achar(rota.i - 3, rota.i + 40);
    if (aqui.d > 60) aqui = achar(0, L.length);
    rota.i = aqui.i;
    const andou = rota.acumulado[aqui.i] + aqui.t * ((rota.acumulado[aqui.i + 1] || 0) - rota.acumulado[aqui.i]);
    if (rota.limites && aqui.d < 40) limite = rota.limites[aqui.i] || 0;
    if (fixo && !(fixo.quieto && fixo.m !== null)) fixo.m = aqui.d < 40 ? andou : null;
    if (conferirDesvio(aqui.d, p)) { if (fixo) fixo.m = null; return; }
    if (rota.acumulado[L.length - 1] - andou < 35 && aqui.d < 60) { falar('Você chegou', 'manobra'); return encerrar(); }
    ((rota.variacao && rota.variacao.paradas) || []).forEach((x, k) => {
      if (!rota.avisados[k] && metros(p, [x.lon, x.lat]) < 300) { rota.avisados[k] = true; falar('Ponto salvo à frente', 'alerta'); }
    });
    seguir(andou);
    avisarRadar();
  }
  /* frases curtas para a voz "Essencial": sem nome de rua */
  const CURTA = { 9: 'mantenha à direita', 10: 'vire à direita', 11: 'curva fechada à direita', 14: 'curva fechada à esquerda', 15: 'vire à esquerda', 16: 'mantenha à esquerda', 18: 'saída à direita', 19: 'saída à esquerda', 20: 'saída à direita', 21: 'saída à esquerda', 23: 'mantenha à direita', 24: 'mantenha à esquerda', 26: 'entre na rotatória', 4: 'destino à frente' };
  /** manobra, tempo e falas a partir de quantos metros já foram (com GPS ou estimados) */
  function seguir(andou) {
    const total = rota.acumulado[rota.acumulado.length - 1], falta = Math.max(0, total - andou);
    rota.andou = andou; rota.falta = falta; rota.resta = (rota.tempo || 0) * falta / (total || 1);
    let k = rota.manobras.findIndex(m => rota.acumulado[m.begin_shape_index] > andou + 5);
    if (k < 0) k = rota.manobras.length - 1;
    const m = rota.manobras[k];
    if (!m) return;
    rota.ate = Math.max(0, rota.acumulado[m.begin_shape_index] - andou);
    rota.prox = { type: m.type, indice: m.begin_shape_index, rua: (m.street_names || [])[0] || m.instruction };
    const cedo = motor() ? 350 : s.v === 'a pé' ? 60 : 150, perto = motor() ? 60 : 25;
    const frase = s.instr === 'Normal' ? m.verbal_pre_transition_instruction || m.instruction : CURTA[m.type];
    if (frase) {
      if (rota.ate < perto && !rota.ditas['p' + k]) { rota.ditas['p' + k] = rota.ditas['c' + k] = true; falar(frase, 'manobra'); }
      else if (rota.ate < cedo && !rota.ditas['c' + k]) { rota.ditas['c' + k] = true; falar('Em ' + dist(rota.ate).replace(' m', ' metros') + ', ' + frase, 'manobra'); }
    }
    const al = alertaAtual();
    if (al && !al.dito && al.tipo !== 'Pedágio') { al.dito = true; falar(al.texto, 'alerta'); }
    (rota.alertas || []).filter(a => a.tipo === 'Pedágio').forEach(a => {
      const f = a.m - andou;
      if (f > 0 && f < 1200 && !a.falado && s.alertas['Pedágio por voz']) { a.falado = true; falar((a.praca.ff ? 'Free flow' : 'Pedágio') + ' a ' + dist(f).replace(' m', ' metros') + ', ' + precoPraca(a.praca), 'alerta'); }
      if (a.praca.ff && f < -20 && f > -500) passouFreeFlow(a.praca);
    });
  }
  async function limiteDaVia() {
    if ((rota && rota.limites) || eu.vel < 8 || Date.now() - consultado < 10000 || (onde && metros([eu.lon, eu.lat], onde) < 80)) return;
    const antes = onde;
    consultado = Date.now(); onde = [eu.lon, eu.lat];
    if (!antes || metros(antes, onde) > 500) { limite = 0; return; }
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
    latencia: () => tempos.length ? Math.round(tempos.reduce((a, b) => a + b) / tempos.length) : 0,
    abrir, entender, digitou, telaDestinos, telaRotas, resumo, painel,
    tema, guiando: () => !!rota, manobraPerto, BANDEIRAS, freeflow,
    escolhendo: () => { abrir(); setTimeout(enquadrar, 200); },
    sairDaEscolha: () => { if (!rota) seguindo = true; },
    noMapa: () => noMapa,
    saiu: () => { noMapa = false; if (ajuste) { ajuste = null; seguindo = true; } },
    limite: () => limite,
    cor: () => { if (mapa && mapa.getLayer('rota')) mapa.setPaintProperty('rota', 'line-color', corRota()); },
    mudouVeiculo: () => { limite = 0; if (rota) refazer(); },
    posicao(g) {
      if (!g) return;
      if (g.rumo === undefined || g.vel < 4) g.rumo = eu ? eu.rumo : undefined;
      const primeira = !eu, novo = !eu || eu.lat !== g.lat || eu.lon !== g.lon || g.vel < 3;
      eu = g;
      // parado, o GPS passeia alguns metros: o cursor só sai do lugar se o ponto sair do raio de erro
      const quieto = !!fixo && g.vel < 3 && metros([fixo.lon, fixo.lat], [g.lon, g.lat]) < Math.max(s.v === 'a pé' ? 6 : 15, Math.min(40, g.acc || 10));
      if (fixo) fixo.quieto = quieto;
      if (quieto) { fixo.vel = 0; fixo.t = Date.now(); }
      else if (novo) fixo = { t: Date.now() - (g.idade || 0) * 1000, lon: g.lon, lat: g.lat, vel: g.vel, rumo: g.rumo, m: fixo ? fixo.m : null };
      suave = g.vel < 2 || Math.abs(g.vel - suave) > 25 ? g.vel : suave * .4 + g.vel * .6;
      if (primeira && mapa) mapa.jumpTo({ center: [g.lon, g.lat], zoom: 15.5 });
      // sem sinal (túnel): a manobra segue pela posição estimada, sem recalcular
      if (g.idade > 4) { if (rota && !rota.desvio && quadro.m !== null && fixo.vel > 8 && g.idade < 180) seguir(quadro.m); return; }
      if (rota) guiar();
      else if (noMapa && s.tela === 'nav') { radaresPerto(); avisarRadar(); }
      registrar(); limiteDaVia(); vigiar();
    },
    agir(c, x) {
      const o = opcoes[sel], l = lugares.find(y => y.id === x);
      if (c === 'lugar') { aviso = ''; lugar(x); }
      else if (c === 'cat') procurar(x);
      else if (c === 'local') { if (achados[+x]) escolherLocal(achados[+x]); }
      else if (c === 'recente') { if (recentes[+x]) usar(recentes[+x]); }
      else if (c === 'apagarrecente') { recentes.splice(+x, 1); gravar('meedrive.recentes', recentes); }
      else if (c === 'centralizar') { seguindo = true; desenha(); }
      else if (c === 'fecharposto') { posto = null; praca = null; }
      else if (c === 'abrirevitar') evitando = !evitando;
      else if (c === 'ev' && destino) { s.pref[s.v][x] = !s.pref[s.v][x]; salvarAjustes(); abrirDestino(destino); }
      else if (c === 'depois') { falar('Destino guardado nos recentes'); pedidoRota++; ir('inicio'); }
      else if (c === 'irposto' && posto) { const d = { nome: 'Posto ' + posto[2], det: posto[3], lat: posto[0], lon: posto[1] }; posto = null; if (x === 'destino') { rota = null; abrirDestino(d); } else escolherLocal(d); }
      else if (c === 'recalcular') { ultimaTentativa = 0; refazer(); }
      else if (c === 'diagnostico') { const t = diario.join('\n') || 'sem registros'; if (N && N.copiar) N.copiar(t); falar('Diagnóstico copiado'); }
      else if (c === 'endereco') buscarEndereco(q);
      else if (c === 'ajustar' && destino) ajustar(destino);
      else if (c === 'pino') confirmarPino(x === 'salvar');
      else if (c === 'sug') { if (sugeridos[+x]) usar(sugeridos[+x]); }
      else if (c === 'ed') { editando = x; }
      else if (c === 'aqui' && l) { if (!eu) aviso = 'Esperando o GPS'; else { Object.assign(l, { lat: eu.lat, lon: eu.lon, det: '', var: [] }); salvar(); } editando = null; }
      else if (c === 'buscarpara' && l) { salvando = x; editando = null; aviso = 'Definir ' + l.nome; setTimeout(() => { if ($('#q')) $('#q').focus(); }, 50); }
      else if (c === 'excluir') { lugares = lugares.filter(y => y.id !== x); editando = null; salvar(); }
      else if (c === 'sel') { sel = +x; tocou = true; pintar(); enquadrar(); desenha(); }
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
