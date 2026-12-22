# Monta teste/app.html: o app real (mesmos arquivos do APK) com um nativo simulado, para ver no navegador.
import base64, pathlib, shutil
aqui = pathlib.Path(__file__).parent
web = aqui.parent / 'app' / 'web'
h = (web / 'index.html').read_text(encoding='utf-8')
png = 'data:image/png;base64,' + base64.b64encode((web / 'mee.png').read_bytes()).decode()
falso = """<script>

window.Mee = {
 estado: () => JSON.stringify({acesso: true, gps: {lat: -23.5614, lon: -46.6559, vel: 0, acc: 8, idade: 1},
   musica: {titulo: 'Estrada do Sol', artista: 'Rafael Lima', fonte: 'Spotify', tocando: true, capa: ''}, mensagens: window.msgs || []}),
 versao: () => '0.1.8', tocandoChamada: () => !!window.toca, falar() {}, midia() {}, ditar: () => true, cancelarDitado() {},
 procurarAtualizacao() {}, sair() {}, tuya() { window.abriuTuya = 1; return true; }, bipe() { window.bipes = (window.bipes || 0) + 1; }, telefone() {}, assistente: () => true, permitirNotificacoes() {}, responder: () => true, chamada() { window.toca = false; }
};
</script>
<script src="app.js"></script>"""
h = h.replace('<script src="app.js"></script>', falso)
(aqui / 'index.html').write_text(h.replace('src="mee.png"', 'src="' + png + '"'), encoding='utf-8')
js = (web / 'app.js').read_text(encoding='utf-8').replace('src="mee.png"', 'src="' + png + '"')
(aqui / 'app.js').write_text(js, encoding='utf-8')
shutil.copy(web / 'nav.js', aqui / 'nav.js')
shutil.copytree(web / 'lib', aqui / 'lib', dirs_exist_ok=True)
