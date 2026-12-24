# Gera app/web/postos.js: postos da ANP (fonte oficial) com a posição conferida no OpenStreetMap.
# uso: python ferramentas/gerar_postos.py [anp.json osm.json]
import json, math, sys, statistics, datetime, urllib.request, urllib.parse, collections, re, unicodedata
UF = 'RJ'
def baixar(url, corpo=None):
    r = urllib.request.Request(url, corpo, {'User-Agent': 'meeDrive-build'})
    return json.load(urllib.request.urlopen(r, timeout=180))
if len(sys.argv) > 2:
    anp, osm = (json.load(open(a, encoding='utf-8')) for a in sys.argv[1:3])
else:
    anp = baixar('https://revendedoresapi.anp.gov.br/v1/combustivel?uf=' + UF)
    osm = baixar('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data':
        '[out:json][timeout:90];area["ISO3166-2"="BR-%s"]->.a;nwr["amenity"="fuel"](area.a);out center tags;' % UF}).encode())
assert anp['searchPageFilter']['totalPagina'] == 1
# para aceitar outra bandeira: uma linha aqui, uma em BANDEIRAS (nav.js) e o ícone em web/postos/
ANP = {'BR': ('VIBRA', 'PETROBRAS'), 'Ipiranga': ('IPIRANGA',), 'Shell': ('RAIZEN', 'RAÍZEN', 'SHELL')}
def bandeira_anp(n): return next((b for b, l in ANP.items() if any(x in n.upper() for x in l)), None)
def bandeira_osm(t):
    n = ' '.join(t.get(k, '') for k in ('brand', 'name', 'operator')).lower()
    if 'ipiranga' in n: return 'Ipiranga'
    if 'shell' in n: return 'Shell'
    if 'petrobras' in n or re.search(r'\bbr\b', n): return 'BR'
def metros(a, b):
    return math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * math.cos(math.radians(a[0])))
livres = [((e.get('lat') or e['center']['lat'], e.get('lon') or e['center']['lon']), bandeira_osm(e.get('tags', {})), e.get('tags', {})) for e in osm['elements']]
postos = [(x, bandeira_anp(x['distribuidora'])) for x in anp['data']]
postos = [(x, b) for x, b in postos if b]
def coord(x):
    a, o = str(x['latitude']).replace(',', '.'), str(x['longitude']).replace(',', '.')
    try: p = (float(a), float(o))
    except ValueError: return None
    casas = min(len(s.partition('.')[2]) for s in (a, o))
    return p if -23.5 < p[0] < -20.7 and -45 < p[1] < -40.9 and casas >= 4 else None
cidades = collections.defaultdict(list)
for x, b in postos:
    if coord(x): cidades[x['municipio']].append(coord(x))
meio = {m: (statistics.median(p[0] for p in l), statistics.median(p[1] for p in l)) for m, l in cidades.items()}
def chave(s): return ' '.join(w for w in re.sub(r'[^A-Z0-9 ]', ' ', unicodedata.normalize('NFD', s.upper()).encode('ascii', 'ignore').decode()).split() if w not in ('RUA', 'AVENIDA', 'AV', 'ESTRADA', 'ESTR', 'RODOVIA', 'ROD', 'R'))
saida, fora, conta = [], [], collections.defaultdict(collections.Counter)
for x, b in postos:
    p = coord(x); c = conta[b]; c['anp'] += 1
    if p and x['municipio'] in meio and metros(p, meio[x['municipio']]) > 60000: p = None
    if p:
        c['com_coordenada'] += 1
        perto = min((o for o in livres if o[1] == b), key=lambda o: metros(o[0], p), default=None)
        if perto and metros(perto[0], p) <= 300:
            p = perto[0]; livres.remove(perto); c['posicao_osm'] += 1
    else:      # sem coordenada: só entra se o OSM tiver a mesma bandeira na mesma rua da mesma cidade
        rua, m = chave(x['endereco'].split(',')[0]), meio.get(x['municipio'])
        achou = [o for o in livres if o[1] == b and m and rua and chave(o[2].get('addr:street', '')) == rua and metros(o[0], m) < 20000]
        if len(achou) == 1:
            p = achou[0][0]; livres.remove(achou[0]); c['resgatado_osm'] += 1
        else:
            fora.append('%s | %s | %s, %s' % (b, x['razaoSocial'], x['endereco'], x['municipio'])); c['fora'] += 1; continue
    nome = re.sub(r'\s+(LTDA|EIRELI|S\.?/?A\.?|ME|EPP)\b\.?.*$', '', x['razaoSocial'].strip()).title()
    saida.append([round(p[0], 6), round(p[1], 6), b, nome[:40], x['cnpj']])
open('app/web/postos.js', 'w', encoding='utf-8', newline='\n').write('window.POSTOS_BASE=' + json.dumps(
    {'uf': UF, 'data': datetime.date.today().isoformat(), 'postos': saida}, ensure_ascii=False, separators=(',', ':')) + ';\n')
for b, c in conta.items(): print(b, dict(c))
print('no mapa', len(saida)); print('fora:'); print('\n'.join(fora))
