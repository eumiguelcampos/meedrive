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
.ctrl .play{width:64px;height:64px}.ctrl .play svg{width:52px;height:52px}.ctrl button svg{width:48px;height:48px}
.manobra span{display:block}
.rota span{overflow:hidden}
.msg{font-size:19px;text-align:center;color:#a7aab1;padding:8px;flex:none}
.foto{font-size:80px}
.faixas b{font-size:30px;width:40px;text-align:center;color:#5c5f66}.faixas b.ok{color:#fff}
'''
corpo = '''<div id="fone"><main id="tela"><div id="conteudo"></div>
<div id="nav" hidden><div id="mapa"></div><div id="n-topo" class="sobre"></div><div id="n-lado" class="lado sobre"></div><div id="n-baixo" class="baixo sobre"></div></div>
<div id="sobre-tela"></div></main></div>'''
open('web/index.html', 'w', encoding='utf-8', newline='\n').write(
    '<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">\n<style>'
    + css + extra + '</style></head><body>\n' + corpo + '\n<script>\n' + icones + '</script>\n<script src="app.js"></script>\n<script src="nav.js"></script>\n</body></html>\n')
