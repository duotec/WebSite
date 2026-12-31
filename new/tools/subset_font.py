#!/usr/bin/env python3
"""Шрифт для счетов в PDF: из Liberation Sans остаются латиница, кириллица и знаки, без хинтинга.
Запуск: python3 tools/subset_font.py LiberationSans-Regular.ttf assets/fonts/invoice-regular.ttf "DuoTEC Invoice" Regular
Имя другое намеренно: лицензия OFL не разрешает изменённому шрифту называться Liberation."""
import struct, sys

src, dst, family, style = sys.argv[1:5]
d = open(src, 'rb').read()
u16 = lambda p, b=d: struct.unpack_from('>H', b, p)[0]
i16 = lambda p, b=d: struct.unpack_from('>h', b, p)[0]
u32 = lambda p, b=d: struct.unpack_from('>I', b, p)[0]
T = {d[12 + 16 * i:16 + 16 * i].decode(): d[u32(20 + 16 * i):u32(20 + 16 * i) + u32(24 + 16 * i)] for i in range(u16(4))}
want = [*range(0x20, 0x7f), *range(0xa0, 0x180), *range(0x400, 0x460), 0x490, 0x491, *range(0x492, 0x4e0), 0x4e8, 0x4e9, 0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2020, 0x2022, 0x2026, 0x202f, 0x2030, 0x2039, 0x203a, 0x20ac, 0x20bd, 0x2116, 0x2122, 0x2212, 0x2215, 0x2248, 0x2260, 0x2264, 0x2265]

# cmap: формат 4 из исходного файла
cm = T['cmap']; sub = next(u32(4 + 8 * i + 4, cm) for i in range(u16(2, cm)) if (u16(4 + 8 * i, cm), u16(6 + 8 * i, cm)) == (3, 1))
c = cm[sub:]; n = u16(6, c) // 2
def gid(ch):
    for i in range(n):
        if u16(14 + 2 * i, c) >= ch:
            s, delta, ro = u16(16 + 2 * n + 2 * i, c), u16(16 + 4 * n + 2 * i, c), 16 + 6 * n + 2 * i
            if s > ch: return 0
            r = u16(ro, c)
            if not r: return (ch + delta) & 0xffff
            g = u16(ro + r + 2 * (ch - s), c)
            return (g + delta) & 0xffff if g else 0
    return 0
chars = {ch: g for ch in want if (g := gid(ch))}
long_loca = i16(50, T['head']); total = u16(4, T['maxp'])
loca = [u32(4 * i, T['loca']) if long_loca else 2 * u16(2 * i, T['loca']) for i in range(total + 1)]
glyph = lambda g: T['glyf'][loca[g]:loca[g + 1]]

# Порядок глифов: .notdef, буквы, затем части составных букв
order = [0] + sorted(set(chars.values())); new = {g: i for i, g in enumerate(order)}
def parts(b):
    p = 10
    while True:
        f = u16(p, b); yield p, u16(p + 2, b); p += 4 + (4 if f & 1 else 2) + (2 if f & 8 else 4 if f & 0x40 else 8 if f & 0x80 else 0)
        if not f & 0x20: return
for g in order:
    b = glyph(g)
    if b and i16(0, b) < 0:
        for _, k in parts(b):
            if k not in new: new[k] = len(order); order.append(k)
out, off = b'', [0]
for g in order:
    b = bytearray(glyph(g))
    if b and i16(0, b) >= 0:                       # простой глиф: убрать инструкции
        p = 10 + 2 * i16(0, b); k = u16(p, b); b[p:p + 2 + k] = b'\0\0'
    elif b:
        end = 10
        for p, k in parts(b):
            f = u16(p, b); struct.pack_into('>HH', b, p, f & ~0x100, new[k]); end = p + 4 + (4 if f & 1 else 2) + (2 if f & 8 else 4 if f & 0x40 else 8 if f & 0x80 else 0)
        b = b[:end]
    out += bytes(b) + b'\0' * (-len(b) % 4); off.append(len(out))
nh = u16(34, T['hhea'])
def metric(g): return (u16(4 * g, T['hmtx']), i16(4 * g + 2, T['hmtx'])) if g < nh else (u16(4 * nh - 4, T['hmtx']), i16(4 * nh + 2 * (g - nh), T['hmtx']))
hmtx = b''.join(struct.pack('>Hh', *metric(g)) for g in order)
head = bytearray(T['head']); struct.pack_into('>I', head, 8, 0); struct.pack_into('>h', head, 50, 1)
hhea = bytearray(T['hhea']); struct.pack_into('>H', hhea, 34, len(order))
maxp = bytearray(T['maxp']); struct.pack_into('>H', maxp, 4, len(order)); struct.pack_into('>7H', maxp, 14, 1, 0, 0, 0, 0, 0, 0)

segs = []
for ch in sorted(chars):
    g = new[chars[ch]]
    if segs and segs[-1][1] == ch - 1 and segs[-1][2] == (g - ch) & 0xffff: segs[-1][1] = ch
    else: segs.append([ch, ch, (g - ch) & 0xffff])
segs.append([0xffff, 0xffff, 1]); m = len(segs); e = m.bit_length() - 1; r = 2 << e
body = struct.pack('>4H', 2 * m, r, e, 2 * m - r) + b''.join(struct.pack('>H', s[1]) for s in segs) + b'\0\0' + b''.join(struct.pack('>H', s[0]) for s in segs) + b''.join(struct.pack('>H', s[2]) for s in segs) + b'\0\0' * m
cmap = struct.pack('>HHHHI', 0, 1, 3, 1, 12) + struct.pack('>HHH', 4, len(body) + 6, 0) + body

# Авторство и лицензия из исходного имени остаются, название новое
nm = T['name']; so = u16(4, nm); keep = {}
for i in range(u16(2, nm)):
    pl, en, la, ni, ln, o = struct.unpack_from('>6H', nm, 6 + 12 * i)
    if (pl, la) == (3, 0x409) and ni in (0, 13, 14): keep[ni] = nm[so + o:so + o + ln].decode('utf-16-be')
keep.update({1: family, 2: style, 3: f'{family} {style} (subset of Liberation Sans)', 4: f'{family} {style}', 5: 'Version 1.0', 6: f"{family.replace(' ', '')}-{style}"})
rec, data = b'', b''
for ni, s in sorted(keep.items()):
    x = s.encode('utf-16-be'); rec += struct.pack('>6H', 3, 1, 0x409, ni, len(x), len(data)); data += x
name = struct.pack('>HHH', 0, len(keep), 6 + len(rec)) + rec + data

tabs = {'OS/2': T['OS/2'], 'cmap': cmap, 'glyf': out, 'head': bytes(head), 'hhea': bytes(hhea), 'hmtx': hmtx, 'loca': b''.join(struct.pack('>I', x) for x in off), 'maxp': bytes(maxp), 'name': name, 'post': struct.pack('>I', 0x30000) + T['post'][4:32]}
def check(b): b += b'\0' * (-len(b) % 4); return sum(struct.unpack(f'>{len(b) // 4}I', b)) & 0xffffffff
k = len(tabs); e = k.bit_length() - 1; r = 16 << e
f = struct.pack('>IHHHH', 0x10000, k, r, e, 16 * k - r); at = 12 + 16 * k; rest = b''
for t, b in sorted(tabs.items()):
    f += t.encode() + struct.pack('>III', check(b), at + len(rest), len(b)); rest += b + b'\0' * (-len(b) % 4)
f = bytearray(f + rest); p = f.index(b'head') + 8; struct.pack_into('>I', f, u32(p, f) + 8, (0xB1B0AFBA - check(bytes(f))) & 0xffffffff)
open(dst, 'wb').write(f); print(dst, len(f), 'байт,', len(chars), 'знаков, нет:', [hex(x) for x in want if x not in chars][:20])
