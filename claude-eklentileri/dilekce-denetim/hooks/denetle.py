#!/usr/bin/env python3
"""Dilekce ve arama denetimi.

Claude bir dosyaya yazmadan ya da disariya arama gondermeden once calisir.
Kurala uymayan islemi durdurur (cikis kodu 2); mesaj Claude'a gider,
Claude metni duzeltip yeniden dener.
"""
import json
import re
import sys

# Denetlenmeyen dosyalar: program, web sitesi ve ayar dosyalari.
KOD_UZANTILARI = ('.html', '.htm', '.js', '.mjs', '.css', '.json', '.ts', '.tsx',
                  '.py', '.sh', '.yml', '.yaml', '.toml', '.svg', '.xml', '.webmanifest')
DENETLENMEYEN_ADLAR = ('CLAUDE.md', 'README.md', 'SKILL.md', 'CHANGELOG.md', 'MEMORY.md')

# Metinde gecmemesi gereken ifadeler (kucuk harfle yazin).
KALIPLAR = [
    'önemle belirtmek gerekir ki',
    'sonuç olarak',
    'ayrıca belirtmek isteriz ki',
    'yapay zeka',
    'yargı pro',
    'claude',
]


def tckn_mi(s):
    d = [int(c) for c in s]
    if d[0] == 0:
        return False
    if (sum(d[0:9:2]) * 7 - sum(d[1:8:2])) % 10 != d[9]:
        return False
    return sum(d[:10]) % 10 == d[10]


def kisisel_veri(metin):
    bulunan = set()
    for m in re.finditer(r'(?<!\d)\d{11}(?!\d)', metin):
        if tckn_mi(m.group()):
            bulunan.add('T.C. kimlik numarası')
    if re.search(r'(?<!\d)(\+?90[\s-]?)?0?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)', metin):
        bulunan.add('cep telefonu')
    if re.search(r'\bTR\s?\d{2}(\s?\d{4}){5}\s?\d{2}\b', metin, re.I):
        bulunan.add('IBAN')
    return sorted(bulunan)


def dur(mesaj):
    print(mesaj, file=sys.stderr)
    sys.exit(2)


def denetlenir_mi(yol):
    ad = yol.replace('\\', '/').rsplit('/', 1)[-1]
    if ad in DENETLENMEYEN_ADLAR or '/.claude/' in yol.replace('\\', '/'):
        return False
    return not ad.lower().endswith(KOD_UZANTILARI)


def main():
    try:
        v = json.load(sys.stdin)
    except Exception:
        sys.exit(0)  # okunamayan girdide isi durdurma
    arac = v.get('tool_name', '') or ''
    girdi = v.get('tool_input', {}) or {}

    # 1) Disari giden aramalar: musteriyi tanimlayan bilgi gonderilmez.
    if 'Yarg_Pro' in arac or arac in ('WebSearch', 'WebFetch'):
        b = kisisel_veri(json.dumps(girdi, ensure_ascii=False))
        if b:
            dur('Durduruldu: sorguda ' + ', '.join(b) + ' var. Müvekkili tanımlayan '
                'bilgi aramaya yazılmaz; sorguyu bu bilgi olmadan yeniden kur.')
        sys.exit(0)

    # 2) Dosyaya yazilan metinler.
    if arac in ('Write', 'Edit', 'MultiEdit'):
        yol = girdi.get('file_path', '') or ''
        if not denetlenir_mi(yol):
            sys.exit(0)
        metin = (girdi.get('content') or '') + (girdi.get('new_string') or '')
        metin += ''.join(e.get('new_string', '') for e in girdi.get('edits', []) or [])
        sorunlar = []
        sapka = sorted(set(re.findall(r'\w*[âÂ]\w*', metin)))
        if sapka:
            sorunlar.append('şapkalı "â" geçen kelimeler: ' + ', '.join(sapka))
        kucuk = metin.lower()
        k = [p for p in KALIPLAR if p in kucuk]
        if k:
            sorunlar.append('kaçınılan ifadeler: ' + ', '.join('"%s"' % p for p in k))
        if sorunlar:
            dur('Durduruldu (' + yol.rsplit('/', 1)[-1] + '): ' + '; '.join(sorunlar)
                + '. Düzeltip yeniden yaz.')
    sys.exit(0)


if __name__ == '__main__':
    main()
