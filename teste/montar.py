# Monta teste/app.html: o app real (mesmos arquivos do APK) com um nativo simulado, para ver no navegador.
import base64, pathlib, shutil
aqui = pathlib.Path(__file__).parent
web = aqui.parent / 'app' / 'web'
h = (web / 'index.html').read_text(encoding='utf-8')
png = 'data:image/png;base64,' + base64.b64encode((web / 'mee.png').read_bytes()).decode()
falso = """<script>

const passo = () => { const t = +sessionStorage.t; if (!t) return {fase: '', versao: ''};
 const total = 8 * 1048576, feito = Math.min(total, Math.round((Date.now() - t) / 30000 * total));
 return {fase: feito < total ? 'baixando' : 'baixado', versao: 'v0.2.0', baixado: feito, total: total}; };
window.Mee = {
 estado: () => JSON.stringify({acesso: true, gps: {lat: -23.5614, lon: -46.6559, vel: 0, acc: 8, idade: 1},
   musica: {titulo: 'Estrada do Sol', artista: 'Rafael Lima', fonte: 'Spotify', tocando: true, capa: ''}, mensagens: window.msgs || [], atualizacao: passo()}),
 versao: () => '0.3.0', tema: () => {}, ajustarVoz: () => {}, fechar: () => { window.fechou = true; }, tocandoChamada: () => !!window.toca, falar() {}, midia() {}, ditar: () => true, cancelarDitado() {},
 procurarAtualizacao(m) { setTimeout(() => window.novaVersao('v0.2.0', m), 700); }, atualizar() { sessionStorage.t = Date.now(); }, instalar() { window.instalou = 1; }, sair() {}, tuya() { window.abriuTuya = 1; return true; }, bipe() { window.bipes = (window.bipes || 0) + 1; }, telefone() {}, assistente: () => true, permitirNotificacoes() {}, responder: () => true, chamada() { window.toca = false; }
};
</script>
<script src="app.js"></script>"""
h = h.replace('<script src="app.js"></script>', falso)
(aqui / 'index.html').write_text(h.replace('src="mee.png"', 'src="' + png + '"'), encoding='utf-8')
js = (web / 'app.js').read_text(encoding='utf-8').replace('src="mee.png"', 'src="' + png + '"')
(aqui / 'app.js').write_text(js, encoding='utf-8')
shutil.copy(web / 'nav.js', aqui / 'nav.js')
shutil.copy(web / 'config.js', aqui / 'config.js')
shutil.copy(web / 'postos.js', aqui / 'postos.js')
shutil.copy(web / 'pedagio.js', aqui / 'pedagio.js')
shutil.copy(web / 'pedagios.js', aqui / 'pedagios.js')
shutil.copytree(web / 'postos', aqui / 'postos', dirs_exist_ok=True)
shutil.copytree(web / 'lib', aqui / 'lib', dirs_exist_ok=True)
