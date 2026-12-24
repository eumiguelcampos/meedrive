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
.radar-mapa{width:34px;height:34px;border-radius:50%;background:#fff;border:4px solid #d8262c;display:grid;place-items:center;color:#111}.radar-mapa b{font:700 13px sans-serif}.radar-mapa svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2}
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
 #t-home{display:block}
 .h1{height:auto;min-height:calc(100% - 36px);gap:6px}
 .h1 .topo{height:20px}.h1 .marca{display:none}.h1 .veic{margin:0 auto;font-size:13px}.h1 .veic svg{width:18px;height:18px}
 .h1 .velo{flex:1 0 auto}.velo b{font-size:92px}.velo span{font-size:16px}.velo .limite{width:42px;height:42px;font-size:16px;border-width:5px}
 .h1 .manobra{padding:4px 12px}.h1 .manobra svg{width:34px;height:34px}.h1 .manobra b{font-size:24px}.h1 .manobra span{font-size:14px}
 .bat{padding:2px 12px;min-height:56px}.bat small{display:inline;margin-left:8px}
 .h1 .musica{display:flex;align-items:center;padding:6px;gap:6px}
 .h1 .musica .faixa{flex:1;min-width:0}.h1 .musica .capa{display:none}
 .h1 .musica .ctrl{margin:0;gap:6px;flex:none}
 .h1 .musica .ctrl button{width:72px;height:72px}.h1 .musica .ctrl button:first-child{display:none}
 .atalhos{display:flex;flex-direction:column;gap:8px;margin-top:8px}
 .atalhos button,#fone .atalhos .so-externa{display:flex;flex-direction:row;justify-content:center;height:84px;flex:none;font-size:26px;gap:14px}
 .atalhos svg{width:40px;height:40px}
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
 #nav .manobra{margin:2px 6px 0;padding:2px 10px}#nav .manobra svg{width:30px;height:30px}#nav .manobra b{font-size:22px}#nav .manobra span{font-size:13px}
 #nav .faixas{margin-top:2px;padding-top:2px}#nav .faixas i{width:32px;height:36px}#nav .faixas i svg{width:25px;height:25px}
 #nav .lado{margin-top:6px;gap:4px}#nav .pil{padding:2px 8px}#nav .pil b{font-size:24px}#nav .limite{width:40px;height:40px;font-size:15px}
 #nav .redondinho{width:46px;height:46px}
 #nav .velocimetro{padding:3px 8px}#nav .velocimetro b{font-size:32px}.placa{width:46px;height:46px;border-width:5px;font-size:18px}
 #nav .cta{height:56px;position:static}
 #nav .pil.radar span{font-size:13px}#nav .pil.radar svg{width:24px;height:24px}
}
'''
corpo = '''<div id="fone"><main id="tela"><div id="conteudo"></div>
<div id="nav" hidden><div id="mapa"></div><div id="n-topo" class="sobre"></div><div id="n-lado" class="lado sobre"></div><div id="n-baixo" class="baixo sobre"></div></div>
<div id="sobre-tela"></div></main></div>'''
open('web/index.html', 'w', encoding='utf-8', newline='\n').write(
    '<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">\n<style>'
    + css + extra + '</style></head><body>\n' + corpo + '\n<script>\n' + icones + '</script>\n<script src="config.js"></script>\n<script src="app.js"></script>\n<script src="nav.js"></script>\n</body></html>\n')
