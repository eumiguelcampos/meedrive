# Ícones do meeDrive a partir do símbolo oficial da mee (hexágono do logo branco).
from PIL import Image, ImageDraw, ImageFont
L = Image.open('../app/web/mee.png').convert('RGBA')
a = L.split()[3].point(lambda v: 255 if v > 40 else 0)
# o símbolo termina na primeira coluna vazia
cols = [a.crop((x, 0, x + 1, L.height)).getbbox() is not None for x in range(L.width)]
ini = cols.index(True); fim = cols.index(False, ini)
S = L.crop((ini, 0, fim, L.height)); S = S.crop(S.split()[3].getbbox())
N = 1024; LAR = (255, 90, 10, 255); BR = (255, 255, 255, 255); FUNDO = (13, 14, 16, 255)
def simbolo(alt, cor):
    m = S.split()[3].resize((round(S.width * alt / S.height), alt), Image.LANCZOS)
    im = Image.new('RGBA', m.size, cor); im.putalpha(m); return im
def base(cor):
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, N - 1, N - 1), 220, fill=cor)
    return im
def por(im, s, y): im.alpha_composite(s, ((N - s.width) // 2, y))
fonte = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 190)

A = base(FUNDO); d = ImageDraw.Draw(A)          # A: arco laranja e "Drive"
d.arc((172, 70, 852, 560), 215, 325, fill=LAR, width=34)
por(A, simbolo(500, BR), 180)
d.text((N / 2, 815), 'Drive', font=fonte, fill=LAR, anchor='mm')
B = base(LAR); por(B, simbolo(640, BR), 192)    # B: fundo laranja, só o símbolo
C = base(FUNDO); d = ImageDraw.Draw(C)          # C: símbolo sobre a estrada
por(C, simbolo(520, BR), 120)
d.polygon([(470, 670), (554, 670), (760, 1000), (264, 1000)], fill=LAR)
for y0, y1, w in ((700, 750, 8), (800, 875, 13), (925, 1000, 19)):
    d.polygon([(512 - w / 2, y0), (512 + w / 2, y0), (512 + w * .75, y1), (512 - w * .75, y1)], fill=FUNDO)

for n, im in zip('ABC', (A, B, C)): im.resize((512, 512), Image.LANCZOS).save(f'icone-{n}.png')
P = Image.new('RGBA', (1700, 640), (60, 62, 68, 255)); d = ImageDraw.Draw(P)
for k, (n, im) in enumerate(zip('ABC', (A, B, C))):
    x = 50 + k * 550
    P.alpha_composite(im.resize((500, 500), Image.LANCZOS), (x, 30))
    d.text((x + 250, 585), n, font=fonte.font_variant(size=60), fill=BR, anchor='mm')
P.save('amostra.png')
