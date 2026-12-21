# aapt2 no Windows grava "assets/css\arquivo": o Android procura com "/". Normaliza os nomes.
import sys
import zipfile

BARRA = chr(92)
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(src) as zi, zipfile.ZipFile(dst, 'w') as zo:
    for info in zi.infolist():
        novo = zipfile.ZipInfo(info.filename.replace(BARRA, '/'), info.date_time)
        novo.compress_type = info.compress_type
        novo.external_attr = info.external_attr
        zo.writestr(novo, zi.read(info.filename))
