/* Telas do meeDrive. O nativo (window.Mee) entrega GPS, música e notificações uma vez por segundo. */
'use strict';
const $ = s => document.querySelector(s), N = window.Mee;
const i = n => `<svg viewBox="0 0 24 24">${P[n]}</svg>`;
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) || padrao; } catch (e) { return padrao; } };
const gravar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const CORES = { Laranja: ['#ff5a0a', '#fff'], Vermelho: ['#e5271b', '#fff'], 'Âmbar': ['#ffab19', '#111'], Azul: ['#1677ff', '#fff'], Verde: ['#1fa855', '#fff'], Branco: ['#f2f3f5', '#111'] };
const VEICULOS = ['carro', 'moto', 'bicicleta', 'patinete', 'a pé'];
const nome = v => v[0].toUpperCase() + v.slice(1);
const motor = () => s.v === 'carro' || s.v === 'moto';

const guardado = ler('meedrive.ajustes', {});
const s = {
  tela: 'inicio', v: guardado.v || 'carro', cor: guardado.cor || 'Laranja', modo: guardado.trad ? guardado.modo : 'Tradicional',
  instr: guardado.instr || (guardado.voz === false ? 'Desativado' : { Completa: 'Normal', 'Só alertas': 'Apenas alertas' }[guardado.nivel] || 'Menos falante'),
  volume: guardado.volume || 'Alto', tema: guardado.tema || 'Automático', pedagios: guardado.pedagios !== false, postos: !!guardado.postos, bandeiras: guardado.bandeiras || ['BR', 'Ipiranga', 'Shell'], viva: !!guardado.viva, cala: guardado.cala !== false, tocador: guardado.tocador !== false, comb: Object.assign({ carro: 'Combustão', moto: 'Combustão' }, guardado.comb),
  abaixa: guardado.abaixa !== false, alertas: Object.assign({ Radar: true, 'Redução': true, Curvas: true, Serra: true, 'Pedágio': true, 'Pedágio por voz': true }, guardado.alertas),
  tol: guardado.tol === undefined ? 5 : guardado.tol, bipe: guardado.bipe !== false,
  apps: Object.assign({ WhatsApp: true, Telegram: true, SMS: true, Strava: true, 'Samsung Health': true }, guardado.apps),
  pref: Object.assign({
    carro: { 'Evitar pedágio': false, 'Evitar rodovia': false, 'Evitar balsa': false }, moto: { 'Evitar pedágio': false, 'Evitar rodovia': false, 'Evitar balsa': false, 'Evitar terra': true },
    bicicleta: { 'Preferir ciclovia': true, 'Evitar subida': false }, patinete: { 'Preferir ciclovia': true, 'Evitar subida': true },
    'a pé': { Atalhos: true, 'Evitar escada': false }
  }, guardado.pref),
  mov: false, pass: false, gps: null, musica: null, acesso: true, atividades: [], chamada: null,
  notif: null, resp: false, rascunho: '', ouvindo: false, versao: N && N.versao ? N.versao() : '', novaVersao: '', consulta: ''
};
/* preferências novas entram também em quem já tinha as antigas salvas */
if (guardado.pref) Object.keys(s.pref).forEach(v => { s.pref[v] = Object.assign({ carro: { 'Evitar rodovia': false }, moto: { 'Evitar pedágio': false, 'Evitar balsa': false } }[v] || {}, s.pref[v]); });
const salvarAjustes = () => gravar('meedrive.ajustes', { v: s.v, cor: s.cor, instr: s.instr, volume: s.volume, tema: s.tema, pedagios: s.pedagios, postos: s.postos, bandeiras: s.bandeiras, viva: s.viva, cala: s.cala, tocador: s.tocador, comb: s.comb, modo: s.modo, trad: true, abaixa: s.abaixa, alertas: s.alertas, tol: s.tol, bipe: s.bipe, apps: s.apps, pref: s.pref });
/* tipo: 'manobra', 'alerta' ou nada (resposta a um toque da pessoa, sempre falada) */
const falar = (t, tipo) => { if (N && t && !(tipo && s.instr === 'Desativado') && !(tipo === 'manobra' && s.instr === 'Apenas alertas')) N.falar(t); };
const INSTRUCOES = ['Normal', 'Menos falante', 'Apenas alertas', 'Desativado'], VOLUMES = { Baixo: .35, 'Médio': .65, Alto: 1 };
const ajustarVoz = () => { if (N && N.ajustarVoz) N.ajustarVoz(VOLUMES[s.volume], s.viva, s.cala); };
const travado = () => s.mov && !s.pass;

const b = (acao, ic, rot, cls) => `<button class="${cls || 'grande'}" data-a="${acao}">${ic ? i(ic) : ''}${rot ? `<span>${rot}</span>` : ''}</button>`;
const topo = (t, volta) => `<div class="topo"><button class="redondo" data-a="${volta || 'ir:inicio'}" aria-label="Voltar">${i('volta')}</button><h1>${esc(t)}</h1><span style="width:56px"></span></div>`;
const capa = (m, cls) => `<div class="capa ${cls || ''}" ${m && m.capa ? `style="background-image:url(${m.capa})"` : ''}>${m && m.capa ? '' : i('nota')}</div>`;
const ctrl = () => `<div class="ctrl">${b('midia:ant', 'ant', '', ' ')}${b('midia:toca', s.musica && s.musica.tocando ? 'pausa' : 'play', '', 'play')}${b('midia:prox', 'prox', '', ' ')}</div>`;
function atividade() {
  if (s.v !== 'bicicleta' && s.v !== 'a pé') return '';
  const a = s.atividades.find(x => s.apps[x.app]);
  return a ? `<div class="card ativ"><div><small>${esc(a.app)} · ${esc(a.titulo)}</small><b style="font-size:22px">${esc(a.texto)}</b></div></div>` : '';
}

/* sem integração: a bateria é vista no próprio app Tuya */
const patinete = () => s.v === 'patinete' ? `<button class="card bat" data-a="tuya">${i('patinete')}<div>Mais opções no app Tuya</div></button>` : '';

/* atualização: verificando, baixando, baixado e erro. Nunca mostra % sem saber o total */
function atualizacao() {
  const u = s.upd || {}, mb = n => (n / 1048576).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (u.fase === 'baixando') {
    const pct = u.total ? Math.floor(u.baixado * 100 / u.total) : null;
    return `<div class="card upd"><div><span>Baixando ${esc(u.versao)}</span><b>${pct === null ? '' : pct + '%'}</b></div><div class="prog ${pct === null ? 'indef' : ''}"><i style="width:${pct === null ? 35 : pct}%"></i></div><small>${mb(u.baixado)}${u.total ? ' de ' + mb(u.total) : ''} MB</small></div>`;
  }
  const calmo = !travado() && !Nav.guiando();
  if (u.fase === 'baixado') return calmo ? `<button class="card op upd-pronta" data-a="instalar">Reiniciar para atualizar<span style="color:var(--lar)">${esc(u.versao)}</span></button>` : '';
  if (u.fase === 'erro') return calmo ? `<button class="card op" data-a="atualizar">Falha ao atualizar<span style="color:var(--lar)">Tentar de novo</span></button>` : '';
  return s.novaVersao && calmo ? `<button class="card op" data-a="atualizar">Atualizar<span style="color:var(--lar)">${esc(s.novaVersao)}</span></button>` : '';
}

/* seção dos Ajustes: fechada mostra só o nome; abre uma de cada vez */
const grupo = (titulo, resumo, dentro) => `<button class="card op grupo ${s.aberta === titulo ? 'aberto' : ''}" data-a="secao:${titulo}">${titulo}<span>${esc(resumo)} <i class="seta">›</i></span></button>${s.aberta === titulo ? `<div class="dentro">${dentro}</div>` : ''}`;
/* abre e recolhe com movimento; anima só no toque, não a cada atualização da tela */
function mover(el, abrindo, fim) {
  if (!el || !el.animate) return fim && fim();
  const cheio = { height: el.offsetHeight + 'px', opacity: 1 }, nada = { height: '0px', opacity: 0 };
  el.style.overflow = 'hidden';
  el.animate(abrindo ? [nada, cheio] : [cheio, nada], { duration: 220, easing: 'ease-out', fill: abrindo ? 'none' : 'forwards' }).onfinish = () => { if (abrindo) el.style.overflow = ''; if (fim) fim(); };
}
function secao(x) {
  const trocarPara = () => { s.aberta = s.aberta === x ? '' : x; desenha(); if (s.aberta) mover($('#t-config .dentro'), true); };
  if (s.aberta) mover($('#t-config .dentro'), false, trocarPara); else trocarPara();
}
function player() {
  if (s.player) return mover($('.player'), false, () => { s.player = false; desenha(); });
  if (Nav.manobraPerto()) return;
  s.player = true; desenha(); mover($('.player'), true);
}
const T = {
  inicio: () => `<div class="tela" id="t-home"><div class="h1">
    <div class="topo"><span class="marca"><img src="mee.png" alt="mee">Drive</span><span class="veic">${i(s.v)}${nome(s.v)}</span></div>
    <div class="velo"><b data-vel>0</b><div class="linhav"><span data-sinal>km/h</span></div><i class="placa" data-limite hidden></i></div>
    ${Nav.resumo()}${atividade()}${patinete()}
    ${atualizacao()}
    ${s.acesso ? `<div class="card musica ${s.musica ? '' : 'vazia'}"><button class="faixa" data-a="ir:musica">${capa(s.musica)}<div><b>${esc(s.musica ? s.musica.titulo : 'Nada tocando')}</b><span>${esc(s.musica ? [s.musica.artista, s.musica.fonte].filter(Boolean).join(' · ') : '')}</span></div></button>${ctrl()}</div>`
      : `<button class="card op" data-a="permitir">Liberar música e mensagens${i('cadeado')}</button>`}
    </div><div class="atalhos">${b('ir:nav', 'ir', 'Navegar', Nav.guiando() ? 'on' : ' ')}${b('assistente', 'mic', 'Voz', ' ')}${b('lugar:casa', 'casa', 'Casa', 'so-externa')}${b('voz', 'ir', 'Falar destino', 'so-externa')}${b('telefone', 'fone', 'Telefone', ' ')}${b('ir:config', 'gear', 'Ajustes', ' ')}</div></div>`,
  musica: () => `<div class="tela">${topo('Música')}${capa(s.musica, 'capona')}
    <div class="centro"><h2>${esc(s.musica ? s.musica.titulo : 'Nada tocando')}</h2><p>${esc(s.musica ? s.musica.artista : '')}</p><p class="fonte">${esc(s.musica ? s.musica.fonte : '')}</p></div>
    <div class="empurra"></div>${ctrl()}<div class="empurra"></div></div>`,
  destinos: () => Nav.telaDestinos(),
  config: () => travado() ? `<div class="tela">${topo('Ajustes')}<div class="trava">${i('cadeado')}Pare para ajustar</div>${b('pass', '', 'Sou passageiro')}</div>` : `<div class="tela" id="t-config">${topo('Ajustes')}
    <div class="veiculos">${VEICULOS.map(v => b('v:' + v, v, nome(v), 'grande ' + (s.v === v ? 'on' : ''))).join('')}</div>
    <div class="sec">${nome(s.v)}</div>${s.comb[s.v] ? `<div class="trio">${['Combustão', 'Elétrico', 'Híbrido'].map(c => `<button class="${s.comb[s.v] === c ? 'on' : ''}" data-a="comb:${c}">${c}</button>`).join('')}</div>` : ''}${Object.keys(s.pref[s.v]).map(k => `<button class="card op ${s.pref[s.v][k] ? 'on' : ''}" data-a="pref:${k}">${k}<i class="chave"></i></button>`).join('')}
    ${grupo('Instruções por voz', s.instr, `${INSTRUCOES.map(n => `<button class="card op escolher ${s.instr === n ? 'on' : ''}" data-a="instr:${n}">${n}<i class="marcar"></i></button>`).join('')}
    <button class="card op" data-a="volume">Volume das instruções<span>${s.volume}</span></button>
    <button class="card op ${s.viva ? 'on' : ''}" data-a="viva">Sempre usar o viva-voz<i class="chave"></i></button>
    <button class="card op ${s.cala ? 'on' : ''}" data-a="cala">Silenciar durante chamadas<i class="chave"></i></button>
    <button class="card op ${s.abaixa ? 'on' : ''}" data-a="abaixa">Abaixar a música<i class="chave"></i></button>`)}
    ${grupo('Mapa e rota', s.modo, `<button class="card op" data-a="trocamodo">Preferência<span>${s.modo}</span></button>
    <button class="card op ${s.tocador ? 'on' : ''}" data-a="tocador">Mostrar tocador de música no mapa<i class="chave"></i></button>`)}
    ${grupo('Alertas', '', `${Object.keys(s.alertas).map(k => `<button class="card op ${s.alertas[k] ? 'on' : ''}" data-a="alerta:${k}">${k}<i class="chave"></i></button>`).join('')}
    <button class="card op ${s.bipe ? 'on' : ''}" data-a="bipe">Apito acima do limite<i class="chave"></i></button>
    <button class="card op" data-a="tol">Tolerância<span>+${s.tol} km/h</span></button>`)}
    <div class="sec">Postos</div><button class="card op ${s.postos ? 'on' : ''}" data-a="postos">Mostrar postos no mapa<i class="chave"></i></button>
    <div class="trio bandeiras">${Nav.BANDEIRAS.map(n => `<button class="${s.bandeiras.indexOf(n) >= 0 ? 'on' : ''}" data-a="bandeira:${n}" aria-pressed="${s.bandeiras.indexOf(n) >= 0}"><img src="postos/${n}.png" alt="">${n}</button>`).join('')}</div>
    <div class="sec">Pedágios</div><button class="card op ${s.pedagios ? 'on' : ''}" data-a="pedagios">Mostrar pedágios no mapa<i class="chave"></i></button>${Nav.freeflow()}
    <div class="sec">Aparência</div><div class="trio">${['Claro', 'Escuro', 'Automático'].map(t => `<button class="${s.tema === t ? 'on' : ''}" data-a="tema:${t}">${t}</button>`).join('')}</div>
    <div class="sec">Cor</div><div class="cores">${Object.keys(CORES).map(n => `<button class="${s.cor === n ? 'on' : ''}" style="background:${CORES[n][0]}" data-a="cor:${n}" aria-label="${n}"></button>`).join('')}</div>
    ${grupo('Ler notificações', s.acesso ? '' : 'Liberar', `<button class="card op" data-a="permitir">Acesso<span style="color:${s.acesso ? '#4cd27a' : '#ff6b5e'}">${s.acesso ? 'Liberado' : 'Liberar'}</span></button>
    ${Object.keys(s.apps).map(k => `<button class="card op ${s.apps[k] ? 'on' : ''}" data-a="app:${k}">${k}<i class="chave"></i></button>`).join('')}`)}
    <div class="sec">Versão ${esc(s.versao)}</div>${atualizacao() || `<button class="card op" data-a="procurar">${s.verificando ? '<span><i class="girando"></i>Verificando…</span>' : s.consulta || 'Verificar atualização'}</button>`}
    <button class="card op" data-a="diagnostico">Copiar registro de erros da rota</button>
    <div class="sobre-mee"><img src="mee.png" alt="mee"></div></div>`
};

function sobreposta() {
  if (s.chamada !== null) return `<div class="tela" id="t-chamada" style="position:absolute;left:0;top:0;right:0;bottom:0;z-index:20"><div class="foto">${esc((s.chamada || '?').charAt(0))}</div><h2>${esc(s.chamada || 'Chamada')}</h2><div class="empurra"></div>
    <div class="dupla"><button class="nao" data-a="chamada:0">${i('x')}Recusar</button><button class="sim" data-a="chamada:1">${i('fone')}Atender</button></div></div>`;
  if (s.ouvindo) return `<div id="voz"><i>${i('mic')}</i>Ouvindo…<button class="grande" data-a="cancelarvoz" style="width:240px">Cancelar</button></div>`;
  const m = s.notif;
  if (!m) return Date.now() < s.saindo ? '<div id="sair">Pressione outra vez para sair</div>' : '';
  return `<div class="card" id="notif"><header><div class="app">${i('msg')}</div><div><b>${esc(m.de)}</b><span>${esc(m.app)}</span>${travado() ? '' : `<span class="previa">${esc(m.texto)}</span>`}</div><button class="redondo" data-a="fechar" aria-label="Fechar">${i('x')}</button></header>
    ${s.rascunho ? `<div class="msg">“${esc(s.rascunho)}”</div><div class="dupla">${b('responder', 'mic', 'Refazer')}${b('enviar', 'ir', 'Enviar', 'grande on')}</div>`
      : `<div class="dupla">${b('ouvir', 'play', 'Ouvir')}${m.responde ? b('resp', 'mic', 'Responder', 'grande on') : ''}</div>`}
    ${s.resp && !s.rascunho ? `<div class="rapidas">${b('responder', '', 'Falar', ' ')}${['Estou a caminho', 'Chego em 10 min', 'Te ligo depois'].map(t => `<button data-a="rapida:${t}">${t}</button>`).join('')}
      ${travado() ? '<button data-a="pass">Sou passageiro</button>' : '<input class="card" id="teclado" placeholder="Escrever" enterkeyhint="send" style="height:64px;color:var(--t-fff);padding:0 16px;font:inherit">'}</div>` : ''}</div>`;
}

/* só reescreve o que mudou, para o botão não sumir debaixo do dedo */
const feito = {};
function trocar(chave, el, html) {
  const foco = document.activeElement;
  if (feito[chave] === html || (foco && foco.tagName === 'INPUT' && el.contains(foco))) return;
  // mantém a rolagem enquanto a tela é a mesma
  const mesma = feito[chave + 'tela'] === s.tela;
  const antes = ['.tela', '.lista'].map(q => { const e = el.querySelector(q); return e ? e.scrollTop : 0; });
  el.innerHTML = feito[chave] = html;
  feito[chave + 'tela'] = s.tela;
  if (mesma) ['.tela', '.lista'].forEach((q, k) => { const e = el.querySelector(q); if (e) e.scrollTop = antes[k]; });
}
/* hora do nascer e do pôr do sol onde a pessoa está (sem posição: 6h e 18h) */
function deDia(quando) {
  const g = s.gps, hora = quando.getHours() + quando.getMinutes() / 60;
  if (!g || !g.lat) return hora >= 6 && hora < 18;
  const rad = Math.PI / 180, ano = new Date(quando.getFullYear(), 0, 0), dia = Math.round((quando - ano) / 86400000);
  const declinacao = -23.44 * rad * Math.cos(2 * Math.PI * (dia + 10) / 365);
  const angulo = Math.acos(Math.max(-1, Math.min(1, (Math.sin(-.83 * rad) - Math.sin(g.lat * rad) * Math.sin(declinacao)) / (Math.cos(g.lat * rad) * Math.cos(declinacao))))) / rad;
  const meioDia = 12 - g.lon / 15 - quando.getTimezoneOffset() / 60;
  return hora > meioDia - angulo / 15 && hora < meioDia + angulo / 15;
}
let claroAtual = null;
function aplicarTema() {
  const claro = s.tema === 'Claro' || s.tema === 'Automático' && deDia(new Date());
  if (claro === claroAtual) return;
  claroAtual = claro;
  document.documentElement.classList.toggle('claro', claro);
  if (N && N.tema) N.tema(claro);
  Nav.tema(claro);
}
function desenha() {
  aplicarTema();
  const f = $('#fone');
  f.dataset.v = s.v;
  f.style.setProperty('--lar', CORES[s.cor][0]);
  f.style.setProperty('--sobre', CORES[s.cor][1]);
  const noMapa = s.tela === 'nav' || s.tela === 'rotas';
  $('#nav').hidden = !noMapa;
  $('#conteudo').hidden = noMapa;
  trocar('conteudo', $('#conteudo'), noMapa ? '' : T[s.tela]());
  if (noMapa) Nav.painel();
  trocar('sobre', $('#sobre-tela'), sobreposta());
  const vel = $('[data-vel]');
  if (vel) {
    vel.textContent = Math.round(s.gps ? s.gps.vel : 0);
    $('[data-sinal]').textContent = s.gps && s.gps.idade < 15 ? 'km/h' : s.local || 'Procurando local';
    const l = $('[data-limite]');
    l.hidden = !motor();
    l.textContent = Nav.limite() || '—';
  }
}

function soltar() { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
function ir(t) { soltar(); if (s.tela === 'rotas' && t !== 'rotas') Nav.sairDaEscolha(); s.tela = t; if (t === 'nav') Nav.abrir(); desenha(); if (t === 'rotas') Nav.escolhendo(); }
/* toque fora do player (mapa, botões) recolhe */
document.addEventListener('pointerdown', e => {
  if (s.player && !(e.target.closest && e.target.closest('.player,[data-a="player"]'))) setTimeout(() => { if (s.player) player(); }, 250);
}, true);
window.voltar = () => {
  if (s.player && s.tela === 'nav') return player();
  if (s.ouvindo) return agir('cancelarvoz');
  if (s.notif) { fechar(); return desenha(); }
  if (s.tela === 'inicio') {
    if (!N) return;
    if (Date.now() < s.saindo) return N.fechar();
    s.saindo = Date.now() + 2500; setTimeout(desenha, 2600);
    return desenha();
  }
  if (s.tela === 'nav') { Nav.saiu(); return ir('inicio'); }
  ir(s.tela === 'rotas' ? 'destinos' : s.tela === 'destinos' && Nav.noMapa() ? 'nav' : 'inicio');
};
function fechar() { s.notif = null; s.resp = false; s.rascunho = ''; }
function ditar(pedido) {
  if (N && N.ditar(pedido)) s.ouvindo = true;
  else falar('Ditado indisponível');
  desenha();
}
window.fimDaVoz = () => { if (s.ouvindo) { s.ouvindo = false; desenha(); } };
window.ditado = (pedido, texto) => {
  s.ouvindo = false;
  if (texto && pedido === 2) s.rascunho = texto;          // resposta: mostra antes de enviar
  else if (texto) Nav.entender(texto);
  desenha();
};
/** chamado pelo nativo quando há Release mais nova */
window.novaVersao = (v, manual) => {
  s.verificando = false;
  s.novaVersao = v === 'erro' ? '' : v;
  s.consulta = !manual || s.novaVersao ? '' : v === 'erro' ? 'Sem resposta do GitHub' : 'Já é a mais nova';
  if (s.consulta) falar(s.consulta);
  desenha();
};
function enviar(texto) {
  const ok = N && s.notif && N.responder(s.notif.id, texto);
  falar(ok ? 'Enviado' : 'Não foi possível enviar');
  fechar();
}

function agir(a) {
  const p = a.indexOf(':'), c = p < 0 ? a : a.slice(0, p), x = p < 0 ? '' : a.slice(p + 1);
  if (c === 'ir') { if (x === 'inicio') Nav.saiu(); return ir(x); }
  if (c === 'telefone') {
    if (travado()) falar('Pare para discar, ou use o telefone do carro');
    else if (N) N.telefone();
    return;
  }
  if (c === 'tuya') { if (!N || !N.tuya()) falar('App Tuya não encontrado'); return; }
  if (c === 'v') { s.v = x; Nav.mudouVeiculo(); }
  else if (c === 'cor') { s.cor = x; Nav.cor(); }
  else if (c === 'pref') s.pref[s.v][x] = !s.pref[s.v][x];
  else if (c === 'app') s.apps[x] = !s.apps[x];
  else if (c === 'secao') return secao(x);
  else if (c === 'instr') s.instr = x;
  else if (c === 'volume') { const n = Object.keys(VOLUMES); s.volume = n[(n.indexOf(s.volume) + 1) % n.length]; ajustarVoz(); falar('Volume ' + s.volume); }
  else if (c === 'viva') { s.viva = !s.viva; ajustarVoz(); falar('Teste de voz'); }
  else if (c === 'cala') { s.cala = !s.cala; ajustarVoz(); }
  else if (c === 'tocador') s.tocador = !s.tocador;
  else if (c === 'player') return player();
  else if (c === 'comb') s.comb[s.v] = x;
  else if (c === 'postos') s.postos = !s.postos;
  else if (c === 'pedagios') s.pedagios = !s.pedagios;
  else if (c === 'tema') s.tema = x;
  else if (c === 'bandeira') s.bandeiras = s.bandeiras.indexOf(x) < 0 ? s.bandeiras.concat(x) : s.bandeiras.filter(n => n !== x);
  else if (c === 'pass') s.pass = true;
  else if (c === 'bipe') s.bipe = !s.bipe;
  else if (c === 'abaixa') { s.abaixa = !s.abaixa; if (N && N.abaixarMusica) N.abaixarMusica(s.abaixa); }
  else if (c === 'trocamodo') s.modo = ['Tradicional', 'Mais rápida', 'Mais curta'][(['Tradicional', 'Mais rápida', 'Mais curta'].indexOf(s.modo) + 1) % 3];
  else if (c === 'alerta') s.alertas[x] = !s.alertas[x];
  else if (c === 'tol') s.tol = s.tol >= 10 ? 0 : s.tol + 5;
  else if (c === 'midia') { if (N) N.midia(x); setTimeout(tique, 300); }
  else if (c === 'permitir') { if (N) N.permitirNotificacoes(); }
  else if (c === 'voz') return ditar(1);
  else if (c === 'assistente') { if (N && !N.assistente()) falar('Assistente indisponível'); return; }
  else if (c === 'cancelarvoz') { s.ouvindo = false; if (N) { N.cancelarDitado(1); N.cancelarDitado(2); } }
  else if (c === 'digitar') {
    s.pass = true; if (s.tela !== 'destinos') s.tela = 'destinos';
    desenha(); if ($('#q')) $('#q').focus();
    return;
  }
  else if (c === 'ouvir') falar(s.notif.de + ': ' + s.notif.texto);
  else if (c === 'resp') s.resp = !s.resp;
  else if (c === 'responder') { s.rascunho = ''; return ditar(2); }
  else if (c === 'enviar') enviar(s.rascunho);
  else if (c === 'rapida') enviar(x);
  else if (c === 'fechar') fechar();
  else if (c === 'chamada') { N.chamada(x === '1'); s.chamada = null; }
  else if (c === 'procurar') { if (N) { s.verificando = true; s.consulta = ''; N.procurarAtualizacao(true); } }
  else if (c === 'atualizar') { if (N) N.atualizar(); setTimeout(tique, 200); }
  else if (c === 'instalar') { if (N && !Nav.guiando()) N.instalar(); }
  else Nav.agir(c, x);
  salvarAjustes();
  desenha();
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el) { soltar(); agir(el.dataset.a); }
});
document.addEventListener('input', e => { if (e.target.id === 'q') Nav.digitou(e.target.value); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'q') { const primeiro = $('#sug [data-a]'); if (primeiro) { soltar(); agir(primeiro.dataset.a); } }
  else if (e.target.id === 'teclado' && e.target.value) { const t = e.target.value; soltar(); enviar(t); desenha(); }
});

let vistas = Date.now(), parado = 0;
function tique() {
  if (!N) return desenha();
  let e;
  try { e = JSON.parse(N.estado()); } catch (erro) { return; }
  s.acesso = !!e.acesso;
  s.gps = e.gps || null;
  s.local = e.local || '';
  s.upd = e.atualizacao || null;
  s.musica = e.musica || null;
  s.atividades = e.atividades || [];
  // em movimento: entra acima de 6 km/h, sai depois de 5 s quase parado (a pé não trava)
  if (s.gps && s.gps.idade < 10 && s.gps.vel > 6 && s.v !== 'a pé') { if (!s.mov) soltar(); s.mov = true; parado = 0; }
  else if (s.mov && ++parado > 5) { s.mov = false; s.pass = false; }
  const toca = N.tocandoChamada();
  if (toca && s.chamada === null) falar('Chamada de ' + (e.chamada || 'número desconhecido'));
  s.chamada = toca ? e.chamada || '' : null;
  const novas = (e.mensagens || []).filter(m => m.quando > vistas && s.apps[m.app]);
  if (novas.length) {
    const m = novas[novas.length - 1];
    vistas = Math.max.apply(null, novas.map(x => x.quando));
    if (!s.rascunho) { s.notif = m; s.resp = false; }
    if (document.hidden) falar('Mensagem de ' + m.de + ': ' + m.texto);
  }
  Nav.posicao(s.gps);
  desenha();
}
window.addEventListener('load', () => { desenha(); setInterval(tique, 1000); if (N) N.procurarAtualizacao(false); if (N && N.abaixarMusica) N.abaixarMusica(s.abaixa); ajustarVoz(); });
