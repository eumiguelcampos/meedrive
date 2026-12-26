# Gera web/index.html com o mesmo CSS e os mesmos ícones do protótipo aprovado.
p = open('../prototipo/index.html', encoding='utf-8').read()
css = p[p.index('<style>') + 7:p.index('/* painel de demonstração */')] if '/* painel de demonstração */' in p else p[p.index('<style>') + 7:p.index('#demo{')]
icones = p[p.index('const P={'):p.index('const i=n=>')]
css = css.replace('inset:0;', 'left:0;top:0;right:0;bottom:0;')
extra = '''
body{padding:0;gap:0;display:block;height:100vh;overflow:hidden;min-height:0;background:#0d0e10}
#fone{width:100%;height:100%;border-radius:0;box-shadow:none}
#tela{display:flex;flex-direction:column;flex:1;min-height:0;position:relative}
#conteudo{flex:1;min-height:0;display:flex;flex-direction:column}
.velo b{font-size:var(--vel)}
@media(max-height:720px){.velo b{font-size:104px}.capona{width:200px;height:200px}}
.capa{background-size:cover;background-position:center}

.faixa>div:last-child{min-width:0}.faixa b,.faixa span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
#nav{position:absolute;left:0;top:0;right:0;bottom:0;display:flex;flex-direction:column;padding-bottom:10px}
#mapa{position:absolute;left:0;top:0;width:100%;height:100%}
.maplibregl-ctrl-attrib{font-size:10px}
.maplibregl-ctrl-bottom-left .maplibregl-ctrl-attrib{margin:0;padding:0 4px;font-size:8px;line-height:12px;background:#0d0e10b3}
.maplibregl-ctrl-attrib,.maplibregl-ctrl-attrib a{color:#8b9098}
/* mapa primeiro: controles menores sobre ele */
#nav{padding-bottom:14px}
#nav .baixo{gap:6px;padding:0 8px}
#nav .cats button{height:52px;gap:2px;font-size:11px;border-radius:14px;background:#1a1b1ee6}
#nav .cats button.on{background:var(--lar)}
#nav .cats svg{width:22px;height:22px}
#nav .eta{padding:4px 4px 4px 12px;gap:6px}#nav .eta b{font-size:20px}#nav .eta span{font-size:13px}
#nav .quad{width:48px;height:48px;border-radius:12px;flex:none}#nav .quad svg{width:24px;height:24px}
#nav .para{flex:1;display:flex;align-items:center;gap:10px;height:48px;font-size:18px;text-align:left}#nav .para svg{width:22px;height:22px}
#nav .manobra{padding:6px 12px}#nav .manobra svg{width:40px;height:40px}#nav .manobra b{font-size:28px}
#nav .pil{padding:4px 10px}#nav .pil b{font-size:30px}#nav .limite{width:48px;height:48px;font-size:18px}
/* play/pause do tamanho dos outros controles */
.ctrl .play{width:64px;height:64px;padding:0;display:grid;place-items:center;flex:none}.ctrl .play svg{width:34px;height:34px}.ctrl button svg{width:48px;height:48px}
.manobra span{display:block}
.rota span{overflow:hidden}
.msg{font-size:19px;text-align:center;color:#a7aab1;padding:8px;flex:none}
.foto{font-size:80px}
.faixas i{width:44px;height:50px;border-radius:8px;background:#2a2c32;display:grid;place-items:center;flex:none}.faixas i.ok{background:var(--lar)}
.faixas i svg{width:34px;height:34px;color:#6b6f78;fill:none;stroke:currentColor;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}.faixas i.ok svg{color:#fff}
.radar-mapa{width:26px;height:26px;border-radius:7px;background:#1a1b1e;border:2px solid #fff;display:grid;place-items:center;color:#fff}.radar-mapa svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linejoin:round}
.posto-mapa{width:28px;height:28px;padding:2px;border:0;border-radius:8px;background:#fff;box-shadow:0 1px 4px #000a;z-index:2;overflow:hidden}.posto-mapa img{display:block;width:100%;height:100%;object-fit:contain}
#nav .posto{pointer-events:auto;margin:0 6px 6px;padding:10px;display:flex;flex-direction:column;gap:10px}
.posto header{display:flex;align-items:center;gap:12px}.posto header img{width:48px;height:48px;padding:3px;border-radius:12px;background:#fff;flex:none}.posto header div{flex:1;min-width:0;text-align:left}.posto b,.posto span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.posto span{color:#a7aab1}
.posto header button{width:52px;height:52px;flex:none;border:0;border-radius:14px;background:#2a2c31;color:#fff;display:grid;place-items:center}.posto header svg{width:26px;height:26px}
.posto>div{display:flex;gap:8px}.posto>div button{flex:1;height:60px;border:0;border-radius:16px;background:#2a2c31;color:#fff;font:700 18px inherit;font-family:inherit}.posto>div .ir{background:var(--lar);color:var(--sobre)}
.bandeiras button{height:84px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}.bandeiras img{width:36px;height:36px;border-radius:8px;background:#fff;padding:3px}.trio.bandeiras button.on{background:#1a1b1e;color:#fff;border-color:var(--lar)}.bandeiras button:not(.on){opacity:.45}
.placa-mapa{width:36px;height:36px;border-radius:50%;background:#fff;border:4px solid #d71f26;color:#000;display:grid;place-items:center;font:800 13px sans-serif}
.pil.radar svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round}
.pil.alerta{background:#ffab19;color:#111;display:flex;align-items:center;gap:8px;font-size:26px}.pil.alerta span{font-size:17px;font-weight:700;color:#111}
#nav .escolha{pointer-events:auto;position:fixed;left:0;right:0;bottom:0;max-height:66vh;display:flex;flex-direction:column;gap:8px;padding:10px;background:#0d0e10f2;border-radius:20px 20px 0 0}
.escolha .par .cta{background:var(--lar);color:var(--sobre);font-weight:700;position:static}
.player header button i{display:block;font-style:normal;transform:rotate(90deg)}
#n-topo,#n-lado,#n-baixo{z-index:10}
.musicaico.on{border:2px solid var(--lar)}.musicaico.apagado{opacity:.35}
#nav .player{pointer-events:auto;margin:0 6px 6px;padding:10px;display:flex;flex-direction:column;gap:10px}
.player header{display:flex;align-items:center;gap:12px}.player header .capa{width:64px;height:64px;flex:none;margin:0}.player header>div:not(.capa){flex:1;min-width:0;text-align:left}
.player b,.player span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.player b{font-size:20px}.player span{font-size:15px;color:#a7aab1}
.player header button{width:56px;height:56px;flex:none;border:0;border-radius:16px;background:#2a2c31;color:#fff;font-size:30px;line-height:1}
.player>div{display:grid;grid-template-columns:1fr 1.3fr 1fr;gap:10px}.player>div button{height:76px;border:0;border-radius:20px;background:#2a2c31;color:#fff;display:grid;place-items:center}.player>div .play{background:var(--lar);color:var(--sobre)}.player>div svg{width:38px;height:38px}
@media(max-height:560px){#nav .player{gap:6px;padding:6px}.player header .capa{display:none}.player header button{width:48px;height:40px}.player b{font-size:16px}.player span{display:none}.player>div button{height:60px}}
@media(orientation:landscape){#nav .player{max-width:380px}}
.card.op.escolher .marcar{width:22px;height:22px;border-radius:50%;border:3px solid #6b6f78}.card.op.escolher.on .marcar{border-color:var(--lar);background:var(--lar);box-shadow:inset 0 0 0 4px #1a1b1e}
#sair{position:absolute;left:50%;bottom:130px;transform:translateX(-50%);z-index:30;background:#f2f2f2;color:#111;padding:12px 20px;border-radius:30px;font-weight:700;white-space:nowrap}
.card.op.grupo{font-weight:700}.card.op.grupo .seta{display:inline-block;font-style:normal;font-size:24px;transition:transform .15s}.card.op.grupo.aberto{border-color:var(--lar)}.card.op.grupo.aberto .seta{transform:rotate(90deg)}
.dentro{display:flex;flex-direction:column;gap:8px;flex:none}
.trio{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;flex:none}.trio button{height:64px;border:2px solid transparent;border-radius:18px;background:#1a1b1e;color:#fff;font:700 16px inherit;font-family:inherit}.trio button.on{background:var(--lar);color:var(--sobre)}
.pedagio-mapa{width:28px;height:28px;border-radius:8px;border:2px solid #111;background:#ffd23f;color:#111;font:800 12px sans-serif;font-style:normal;display:grid;place-items:center;padding:0;flex:none;z-index:2}.pedagio-mapa.ff{background:#8d6bff;color:#fff}.pedagio-mapa svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2.4}
.posto p{margin:0;text-align:left}.posto p strong{font-size:28px;margin-right:8px}.posto p small{color:#a7aab1}
.rotulo{border:2px solid #555b66;border-radius:12px;background:#1a1b1e;color:#fff;padding:5px 9px;font:700 13px sans-serif;white-space:nowrap;z-index:3}.rotulo.on{background:var(--lar);border-color:#fff;color:var(--sobre);z-index:4}
.evitar{pointer-events:auto;position:fixed;top:10px;right:10px;display:flex;flex-direction:column;gap:6px;align-items:stretch}.evitar button{height:48px;padding:0 18px;border:2px solid #555b66;border-radius:14px;background:#1a1b1e;color:#fff;font:700 16px sans-serif}.evitar button.on{border-color:var(--lar);color:var(--lar)}
.alt .t{display:flex;align-items:center;gap:8px;width:100%}.alt .t b{font-size:28px;margin:0}.alt .t u{text-decoration:none;font-size:13px;font-weight:700;background:#2a2c31;border-radius:8px;padding:3px 8px}.alt .t s{text-decoration:none;margin-left:auto;font-size:17px}.alt strong{font-weight:600;font-size:16px!important}.alt.vazio{min-height:86px;align-items:center;justify-content:center}
.longe .placa-mapa{display:none}
.escolha .topo{flex:none}.escolha .lista{overflow-y:auto;min-height:0;display:flex;flex-direction:column;gap:8px}.escolha .par{flex:none;display:flex;gap:8px}.escolha .par>*{flex:1;height:64px;margin:0}
.alt{display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:2px;padding:10px 14px;flex:none;width:100%}.alt.on{border:2px solid var(--lar)}
.alt em{font-style:normal;font-size:13px;font-weight:700;color:var(--lar)}.alt strong{font-size:19px}.alt span{font-size:16px}.alt span b{font-size:28px;margin-right:6px}.alt small{font-size:15px;color:#a7aab1}
.centrar{width:60px;height:60px;padding:0;display:grid;place-items:center;color:var(--lar);pointer-events:auto}.centrar svg{width:32px;height:32px}
.velocimetro{display:flex;align-items:center;gap:8px;text-align:center}
#nav .velocimetro{padding:6px 10px}#nav .velocimetro b{font-size:40px;display:block;line-height:1}
.placa{width:58px;height:58px;border-radius:50%;background:#fff;border:6px solid #d71f26;color:#000;display:grid;place-items:center;font:800 22px/1 sans-serif;font-style:normal;flex:none}
#nav .velocimetro.acima{background:#d71f26;color:#fff}.acima .placa{box-shadow:0 0 0 3px #fff}
.redondinho{width:52px;height:52px;border-radius:50%;padding:0;display:grid;place-items:center;color:var(--lar);pointer-events:auto}.redondinho svg{width:26px;height:26px}
.pino{position:fixed;left:50%;top:50%;width:30px;height:30px;margin:-36px 0 0 -15px;border-radius:50% 50% 50% 0;background:var(--lar);border:4px solid #fff;box-sizing:border-box;transform:rotate(-45deg);pointer-events:none}
.ajuste{margin:8px;text-align:center;font-size:20px}.ajuste small{display:block;font-size:15px}
.girando{display:inline-block;width:18px;height:18px;margin-right:8px;border-radius:50%;border:3px solid #555;border-top-color:var(--lar);animation:gira 1s linear infinite;vertical-align:middle}
@keyframes gira{to{transform:rotate(360deg)}}
.upd{padding:10px 16px}.upd>div:first-child{display:flex;justify-content:space-between;gap:8px;font-size:18px}.upd small{opacity:.7}
.prog{height:10px;border-radius:5px;background:#33353b;overflow:hidden;margin:8px 0 4px}.prog i{display:block;height:100%;background:var(--lar);transition:width .8s linear}
.prog.indef i{animation:vaivem 1.2s ease-in-out infinite alternate}
@keyframes vaivem{from{transform:translateX(0)}to{transform:translateX(185%)}}
#nav .pil.baixa{padding:4px 10px;font-size:13px}
.cats4[hidden]{display:none}
.so-externa,#fone .so-externa{display:none}
.velo .placa{margin-top:6px}
.musica.vazia .ctrl button:first-child,.musica.vazia .ctrl button:last-child{display:none}.musica.vazia .faixa{display:none}
.h1{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}
.bat{padding:8px 16px;width:100%;min-height:64px;text-align:left}
.previa{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:15px!important}
.atalhos button span,.cats4 span,.cats span,.veiculos span{white-space:nowrap}
/* tela estreita: aperta espaço e texto secundário, não os botões */
@media(max-width:380px){
 .tela{padding-left:10px;padding-right:10px;gap:8px}
 .atalhos{gap:6px}.atalhos button{font-size:13px}
 .cats4{grid-template-columns:1fr 1fr}
 .cores{grid-template-columns:repeat(3,1fr)}
 .marca{font-size:20px}.marca img{height:26px}
 .rota{padding:0 12px;gap:8px}.rota b{font-size:26px;min-width:78px}
 .faixa b{font-size:17px}
}
/* tela externa do Flip (baixa e quase quadrada): um item por linha, rolando na vertical */
@media(max-height:560px){
 .tela{overflow-y:auto;scrollbar-width:none;padding:4px 10px 10px;gap:8px}
 .tela>*,.h1>*{flex-shrink:0}
 .topo{height:48px}.redondo{width:48px;height:48px}.topo h1{font-size:22px}
 #t-home{display:flex;flex-direction:column;overflow:hidden;padding:4px 8px 8px;gap:6px}
 .h1{height:auto;flex:1;min-height:0;gap:6px;overflow:hidden}
 .h1 .topo{height:18px;flex:none}.h1 .marca{display:none}.h1 .veic{margin:0 auto;font-size:13px}.h1 .veic svg{width:18px;height:18px}
 .h1 .velo{flex:1 1 auto;min-height:92px;flex-direction:row;justify-content:center;align-items:center;gap:22px}.velo b{font-size:84px}.velo span{font-size:15px}.velo .placa{width:78px;height:78px;border-width:8px;font-size:30px;margin:0}
 .h1 .manobra{padding:4px 12px;flex:none}.h1 .manobra svg{width:36px;height:36px}.h1 .manobra b{font-size:28px}.h1 .manobra span{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .bat{padding:2px 12px;min-height:44px}.ativ{display:none}
 .h1 .musica{display:flex;align-items:center;padding:4px 6px;gap:6px;flex:none}
 .h1 .musica.vazia{display:none}
 .h1 .musica .faixa{flex:1;min-width:0}.h1 .musica .capa{display:none}
 .h1 .musica .ctrl{margin:0;gap:6px;flex:none}
 .h1 .musica .ctrl button{width:56px;height:56px}.h1 .musica .ctrl .play svg{width:28px;height:28px}.h1 .musica .ctrl button:first-child{display:none}
 .h1 .upd{padding:4px 12px}.h1 .card.op{min-height:44px;height:44px;flex:none}
 #t-home .atalhos{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;flex:none;margin:0}
 #t-home .atalhos button{display:flex;flex-direction:column;justify-content:center;align-items:center;height:92px;font-size:15px;gap:6px;padding:0}
 #t-home .atalhos svg{width:40px;height:40px}
 #fone .atalhos .so-externa{display:none}
 .capa.capona{width:96px;height:96px}.centro h2{font-size:24px}.centro p{font-size:16px}
 .lista{flex:none;overflow:visible}
 .cta{position:sticky;bottom:0;height:72px}
 .busca .redondo{width:52px}
 .cats4{grid-template-columns:1fr 1fr}.cats4 button{height:72px}
 #notif{top:0;bottom:0;left:0;right:0;border-radius:0;overflow-y:auto;padding:10px}
 #notif header{margin-bottom:8px}#notif .dupla{grid-template-columns:1fr}#notif .dupla button{height:76px;font-size:24px;flex-shrink:0}
 #t-chamada{padding:8px 10px;justify-content:center}#t-chamada .foto{width:76px;height:76px;font-size:36px}#t-chamada h2{font-size:28px;margin-top:6px}
 #t-chamada .dupla button{height:128px;font-size:22px;gap:6px}
 #voz{gap:14px;font-size:22px}#voz i{width:100px;height:100px}
 .trava{gap:8px}.trava svg{width:48px;height:48px}
 /* mapa: barra de baixo numa linha só; o resto abre em "⋯" */
 #nav{padding-bottom:12px}
 #fone #nav .so-externa{display:grid}
 #nav .cats,#nav .eta .extra{display:none}
 #fone.mais #nav .cats{display:grid;grid-template-columns:1fr 1fr}#fone.mais #nav .cats button{height:60px;font-size:13px}
 #fone.mais #nav .eta .extra{display:grid}#nav .eta{flex-wrap:wrap}
 #nav .manobra{margin:2px 6px 0;padding:2px 10px}#nav .manobra svg{width:38px;height:38px}#nav .manobra b{font-size:30px}#nav .manobra span{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 #nav .faixas{margin-top:2px;padding-top:2px}#nav .faixas i{width:42px;height:42px}#nav .faixas i svg{width:32px;height:32px}
 #nav .escolha{max-height:100%;top:0;border-radius:0}.escolha .topo{height:44px}
 .escolha .lista{flex:1;overflow-y:auto}.escolha .par>*{height:52px}.escolha .topo button{width:44px;height:44px}.alt{padding:6px 12px}.alt .t{white-space:nowrap}.alt .t b{font-size:24px}.alt .t u{font-size:11px;padding:2px 6px}.alt .t s{font-size:14px}.alt strong{font-size:13px!important}.alt small{font-size:12px}
 #nav .lado{margin-top:6px;gap:4px}#nav .pil{padding:2px 8px}#nav .pil b{font-size:24px}#nav .limite{width:40px;height:40px;font-size:15px}
 #nav .redondinho{width:46px;height:46px}
 #nav .velocimetro{padding:3px 8px}#nav .velocimetro b{font-size:38px}#nav .placa{width:56px;height:56px;border-width:6px;font-size:22px}
 #nav .cta{height:56px;position:static}
 #nav .pil.radar span,#nav .pil.alerta span{font-size:15px}#nav .pil.radar svg{width:28px;height:28px}
 #nav .eta span{display:none}
}
/* deitado: a manobra ocupa metade, o mapa fica livre ao lado */
@media(orientation:landscape){
 #n-topo{max-width:56%}
 #nav .escolha{left:auto;top:0;width:52%;max-height:100%;border-radius:0}
}
'''
corpo = '''<div id="fone"><main id="tela"><div id="conteudo"></div>
<div id="nav" hidden><div id="mapa"></div><div id="n-topo" class="sobre"></div><div id="n-lado" class="lado sobre"></div><div id="n-baixo" class="baixo sobre"></div></div>
<div id="sobre-tela"></div></main></div>'''
import re
FUNDOS = {'#050506': '#e9eaee', '#0d0e10': '#f1f2f5', '#0d0e10f2': '#f1f2f5f5', '#0d0e10b3': '#f1f2f5c4', '#0a0a0cf2': '#f1f2f5f5', '#141518f5': '#fffffff5',
          '#1a1b1e': '#ffffff', '#1a1b1ee6': '#ffffffea', '#1f2024': '#e9ebef', '#2a2c31': '#e3e5ea', '#2b2d32': '#e3e5ea', '#2a2c32': '#e3e5ea', '#33353b': '#dde0e6',
          '#3a3c42': '#cdd1d9', '#43464d': '#c3c7d0', '#2c2e33': '#d5d8de', '#555b66': '#b9bdc6', '#555': '#b9bdc6', '#3b2a24': '#ffe4d6', '#2b1d17': '#ffe4d6', '#2a1210': '#fde0dd'}
TEXTOS = {'#fff': '#15171a', '#a7aab1': '#565b64', '#c9cbd0': '#3a3e46', '#d5d7db': '#2c3036', '#8b9098': '#6a6f78', '#5c5f66': '#70757e', '#6b6f78': '#8a8f98'}
PLACAS = ('.placa', '.limite', '.posto-mapa', '.pedagio-mapa', '.radar-mapa', '.posto header img', '.bandeiras img', '#sair', '.cores')
claro, escuro = {}, {}
def var(prefixo, cor, tabela):
    nome = '--%s-%s' % (prefixo, cor[1:])
    escuro[nome] = cor; claro[nome] = tabela[cor]
    return 'var(%s)' % nome
def pintar(regra):
    seletor, corpo = regra.group(1), regra.group(2)
    if any(x in seletor for x in PLACAS): return regra.group(0)
    fundo = ';'.join(d for d in corpo.split(';') if d.strip().startswith('background'))
    colorido = bool(re.search(r'var\(--(lar|verm)\)|#(2bb24c|1f9d48|d71f26|ffab19|8d6bff|ffd23f|e5271b)', fundo))
    saida = []
    for d in corpo.split(';'):
        prop, _, valor = d.partition(':')
        p = prop.strip()
        if p == 'color':
            if not colorido: valor = re.sub(r'#[0-9a-fA-F]{3,8}\b', lambda m: var('t', m.group(0).lower(), TEXTOS) if m.group(0).lower() in TEXTOS else m.group(0), valor)
        elif p.startswith(('background', 'border', '--card', '--linha', 'box-shadow')):
            valor = re.sub(r'#[0-9a-fA-F]{3,8}\b', lambda m: var('f', m.group(0).lower(), FUNDOS) if m.group(0).lower() in FUNDOS else m.group(0), valor)
        saida.append(prop + (_ + valor if _ else ''))
    return seletor + '{' + ';'.join(saida) + '}'
tudo = re.sub(r'([^{}]+)\{([^{}]*)\}', pintar, css + extra)
tudo = (':root{%s}\nhtml.claro{%s}\n' % (';'.join('%s:%s' % x for x in escuro.items()), ';'.join('%s:%s' % x for x in claro.items()))
        + tudo + '\n#fone{color:var(--t-fff)}html.claro body{background:#e9eaee}html.claro .marca img,html.claro .sobre-mee img{filter:brightness(0)}\n')
escuro.setdefault('--t-fff', '#fff')
open('web/index.html', 'w', encoding='utf-8', newline='\n').write(
    '<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">\n<style>'
    + tudo + '</style></head><body>\n' + corpo + '\n<script>\n' + icones + '</script>\n<script src="config.js"></script>\n<script src="postos.js"></script>\n<script src="pedagio.js"></script>\n<script src="pedagios.js"></script>\n<script src="app.js"></script>\n<script src="nav.js"></script>\n</body></html>\n')
