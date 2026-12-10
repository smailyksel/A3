#!/usr/bin/env python3
"""Dilekce ve arama denetimi.

Claude bir dosyaya yazmadan ya da disariya arama gondermeden once calisir.
Kurala uymayan islemi durdurur (cikis kodu 2); mesaj Claude'a gider,
Claude metni duzeltip yeniden dener.
"""
import glob
import json
import os
import re
import sys

# Denetlenmeyen dosyalar: program, web sitesi ve ayar dosyalari.
KOD_UZANTILARI = ('.html', '.htm', '.js', '.mjs', '.css', '.json', '.ts', '.tsx',
                  '.py', '.sh', '.yml', '.yaml', '.toml', '.svg', '.xml', '.webmanifest')
DENETLENMEYEN_KLASORLER = ('/.claude/', '/claude-eklentileri/', '/agents/', '/skills/')
DENETLENMEYEN_ADLAR = ('CLAUDE.md', 'README.md', 'SKILL.md', 'CHANGELOG.md', 'MEMORY.md')

# Metinde gecmemesi gereken ifadeler (kucuk harfle yazin).
KALIPLAR = [
    'önemle belirtmek gerekir ki',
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

# Esas/karar cifti: "2026/546 E., 2026/3879 K." ya da "E. 2026/546, K. 2026/3879" gibi.
_NO = r'(\d{4})\s*/\s*(\d+)'
_E = r'(?:E\.|Esas(?:\s*(?:No|Numaras[ıi]|Sayıs[ıi]))?\.?)'
_K = r'(?:K\.|Karar(?:\s*(?:No|Numaras[ıi]|Sayıs[ıi]))?\.?)'
_ARA = r'[\s,;:\-–]*'
KUNYE_DESENLERI = [
    re.compile(_NO + r'\s*' + _E + _ARA + _NO + r'\s*' + _K, re.I),        # 2026/546 E., 2026/3879 K.
    re.compile(_E + r'\s*:?\s*' + _NO + _ARA + _K + r'\s*:?\s*' + _NO, re.I),  # E. 2026/546, K. 2026/3879
]


YAZMA_ARACLARI = ('Write', 'Edit', 'MultiEdit', 'NotebookEdit')


def kunyeler(metin):
    bulunan = set()
    for desen in KUNYE_DESENLERI:
        for m in desen.finditer(metin):
            y1, s1, y2, s2 = m.groups()
            bulunan.add('%s/%s E., %s/%s K.' % (y1, int(s1), y2, int(s2)))
    return bulunan


def _blok_metni(icerik):
    if isinstance(icerik, str):
        return icerik
    if isinstance(icerik, list):
        return ' '.join(_blok_metni(b.get('text', b.get('content', ''))) if isinstance(b, dict)
                        else str(b) for b in icerik)
    return ''


def kaynak_kunyeleri(transcript):
    """Oturum kaydindan kunyeleri kaynagina gore toplar.

    tam_metin: ictihat_getir / kurum_karari_getir ile acilmis kararlar
    arama: yalnizca arama sonucunda gorunenler
    diger: kullanicinin mesajlari ve okunan dosyalar (dosyanin kendi numaralari gibi)
    """
    tam_metin, arama, diger = set(), set(), set()
    dosyalar = [transcript]
    oturum_klasoru = transcript[:-len('.jsonl')] if transcript.endswith('.jsonl') else ''
    if oturum_klasoru and os.path.isdir(oturum_klasoru):
        dosyalar += glob.glob(os.path.join(oturum_klasoru, '**', '*.jsonl'), recursive=True)
    for yol in dosyalar:
        araclar = {}
        try:
            satirlar = open(yol, encoding='utf-8', errors='replace').readlines()
        except OSError:
            continue
        for satir in satirlar:
            try:
                kayit = json.loads(satir)
            except ValueError:
                continue
            mesaj = kayit.get('message') or {}
            icerik = mesaj.get('content')
            if kayit.get('type') == 'user' and isinstance(icerik, str):
                diger |= kunyeler(icerik)
                continue
            if not isinstance(icerik, list):
                continue
            for b in icerik:
                if not isinstance(b, dict):
                    continue
                if b.get('type') == 'tool_use':
                    araclar[b.get('id')] = b.get('name', '')
                elif b.get('type') == 'tool_result':
                    ad = araclar.get(b.get('tool_use_id'), '')
                    if b.get('is_error') or ad in YAZMA_ARACLARI:
                        continue  # kancanin kendi uyarisi ve yazilan metin kaynak sayilmaz
                    k = kunyeler(_blok_metni(b.get('content')))
                    if 'Yarg_Pro' in ad and ad.endswith('_getir'):
                        tam_metin |= k
                    elif 'Yarg_Pro' in ad:
                        arama |= k
                    else:
                        diger |= k
                elif b.get('type') == 'text' and kayit.get('type') == 'user':
                    diger |= kunyeler(b.get('text', ''))
    return tam_metin, arama, diger


def kunye_sorunlari(yeni_kunyeler, transcript):
    if not yeni_kunyeler or not transcript or not os.path.exists(transcript):
        return []
    tam_metin, arama, diger = kaynak_kunyeleri(transcript)
    acilmamis = sorted(k for k in yeni_kunyeler if k not in tam_metin and k not in diger and k in arama)
    kaynaksiz = sorted(k for k in yeni_kunyeler if k not in tam_metin and k not in diger and k not in arama)
    sorunlar = []
    if acilmamis:
        sorunlar.append('tam metni açılmadan atıf yapılan kararlar: ' + '; '.join(acilmamis)
                        + ' (ictihat_getir ile aç, künyeyi ve ilgili pasajı doğrula)')
    if kaynaksiz:
        sorunlar.append('bu oturumdaki hiçbir kaynakta görünmeyen künyeler: ' + '; '.join(kaynaksiz)
                        + ' (karar Yargı PRO ile bulunup tam metni açılmadıkça metne girmez)')
    return sorunlar


def dur(mesaj):
    print(mesaj, file=sys.stderr)
    sys.exit(2)


def denetlenir_mi(yol):
    ad = yol.replace('\\', '/').rsplit('/', 1)[-1]
    duz = yol.replace('\\', '/')
    if ad in DENETLENMEYEN_ADLAR or any(k in duz for k in DENETLENMEYEN_KLASORLER):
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
        eski = (girdi.get('old_string') or '') + ''.join(
            e.get('old_string', '') for e in girdi.get('edits', []) or [])
        try:
            sorunlar += kunye_sorunlari(kunyeler(metin) - kunyeler(eski), v.get('transcript_path', ''))
        except Exception:
            pass  # kunye denetimi bozulursa yazmayi engelleme
        if sorunlar:
            dur('Durduruldu (' + yol.rsplit('/', 1)[-1] + '): ' + '; '.join(sorunlar)
                + '. Düzeltip yeniden yaz.')
    sys.exit(0)


if __name__ == '__main__':
    main()
