/* Praças de pedágio: leitura do OpenStreetMap, cruzamento com a rota e custo.
   Usado pelo app e por ferramentas/gerar_pedagios.js (uma regra só para os dois). */
(function (raiz) {
  const R = Math.PI / 180;
  const metros = (a, b) => { const x = (b[0] - a[0]) * R * Math.cos((a[1] + b[1]) / 2 * R), y = (b[1] - a[1]) * R; return Math.sqrt(x * x + y * y) * 6371000; };
  const azimute = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * R), b[1] - a[1]) / R + 360) % 360;
  const difere = (a, b) => Math.abs((a - b + 540) % 360 - 180);

  /* "Mo-Fr 18.40BRL/motorcar;Sa-Su 30.60BRL/motorcar;..." -> {carro:[semana, fds], moto, eixo} */
  function tarifa(txt) {
    const t = {};
    String(txt || '').split(';').forEach(parte => {
      const m = parte.trim().match(/^(Mo-Fr |Sa-Su )?([\d.]+) ?BRL\/(motorcar|motorcycle|hgv)/);
      if (!m) return;
      const k = { motorcar: 'carro', motorcycle: 'moto', hgv: 'eixo' }[m[3]], v = t[k] || (t[k] = [null, null]);
      if (m[1] !== 'Sa-Su ') v[0] = +m[2];
      if (m[1] !== 'Mo-Fr ') v[1] = +m[2];
    });
    return t;
  }

  /** elementos do Overpass (praças + vias que passam nelas) -> praças, uma por sentido cobrado */
  function converter(elementos) {
    const vias = elementos.filter(x => x.type === 'way' && x.nodes && x.geometry), visto = {}, soltas = [];
    elementos.forEach(x => {
      const t = x.tags || {}, ff = t.highway === 'toll_gantry';
      if (!(t.barrier === 'toll_booth' || ff) || visto[x.id]) return;
      visto[x.id] = true;
      const p = x.type === 'node' ? [x.lon, x.lat] : x.center && [x.center.lon, x.center.lat];
      if (!p) return;
      const via = vias.find(w => w.nodes.indexOf(x.id) >= 0), vt = (via && via.tags) || {};
      let rumo = null;
      if (via && (vt.oneway === 'yes' || vt.oneway === '-1')) {          // pista de mão única: o sentido é o da pista
        const k = via.nodes.indexOf(x.id), a = via.geometry[Math.max(0, k - 1)], b = via.geometry[Math.min(via.geometry.length - 1, k + 1)];
        rumo = azimute([a.lon, a.lat], [b.lon, b.lat]);
        if (vt.oneway === '-1') rumo = (rumo + 180) % 360;
      } else if (/^\d+$/.test(t.direction || '')) rumo = +t.direction;
      soltas.push({ p, rumo: rumo === null ? null : Math.round(rumo), ff: ff ? 1 : 0, nome: t.name || '', via: vt.ref || vt.name || '', op: t.operator || '',
        tarifa: tarifa(t.charge), fonte: 'OpenStreetMap', data: t.check_date || (x.timestamp || '').slice(0, 10) });
    });
    const saida = [];
    soltas.forEach(a => {       // várias cabines lado a lado são uma praça
      const igual = saida.find(b => metros(a.p, b.p) < 300 && (a.rumo === null || b.rumo === null || difere(a.rumo, b.rumo) < 45));
      if (!igual) return saida.push(a);
      if (!Object.keys(igual.tarifa).length) { igual.tarifa = a.tarifa; igual.data = a.data; }
      igual.nome = igual.nome || a.nome; igual.via = igual.via || a.via; igual.op = igual.op || a.op;
      if (igual.rumo === null) igual.rumo = a.rumo;
    });
    return saida;
  }

  function indice(lista) {
    const g = {};
    lista.forEach(x => { const k = Math.floor(x.p[0] * 50) + ',' + Math.floor(x.p[1] * 50); (g[k] || (g[k] = [])).push(x); });
    return (p, f) => {
      const a = Math.floor(p[0] * 50), b = Math.floor(p[1] * 50);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) (g[(a + i) + ',' + (b + j)] || []).forEach(f);
    };
  }

  /** praças que a rota atravessa no sentido cobrado, em ordem; só olha o corredor da rota */
  function naRota(perto, pontos) {
    const achadas = [];
    let andado = 0;
    for (let k = 0; k < pontos.length - 1; k++) {
      const a = pontos[k], b = pontos[k + 1], comp = metros(a, b), rumo = azimute(a, b);
      for (let s = 0; s <= comp; s += 1000) {
        const f = comp ? Math.min(1, s / comp) : 0;
        perto([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], x => {
          const cos = Math.cos(a[1] * R), bx = (b[0] - a[0]) * cos, by = b[1] - a[1], px = (x.p[0] - a[0]) * cos, py = x.p[1] - a[1];
          const t = Math.max(0, Math.min(1, (px * bx + py * by) / (bx * bx + by * by || 1)));
          const d = metros(x.p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          if (d > 30 || (x.rumo !== null && difere(rumo, x.rumo) > 60)) return;
          const m = andado + comp * t;
          if (!achadas.some(y => Math.abs(y.m - m) < 700)) achadas.push({ x, m });
        });
      }
      andado += comp;
    }
    return achadas.sort((a, b) => a.m - b.m);
  }

  const dinheiro = v => 'R$ ' + v.toFixed(2).replace('.', ',');
  function valor(x, veiculo, quando) {
    const t = x.tarifa[veiculo === 'moto' ? 'moto' : 'carro'], d = (quando || new Date()).getDay();
    if (!t) return null;
    const v = t[d === 0 || d === 6 ? 1 : 0];
    return v === null || v === undefined ? null : v;
  }
  function custo(passagens, veiculo, quando) {
    let soma = 0, sem = 0;
    passagens.forEach(q => { const v = valor(q.x, veiculo, quando); if (v === null) sem++; else soma += v; });
    return { n: passagens.length, soma, sem };
  }

  raiz.Pedagio = { converter, tarifa, indice, naRota, custo, valor, dinheiro, metros, azimute, difere };
})(typeof module !== 'undefined' ? module.exports : window);
