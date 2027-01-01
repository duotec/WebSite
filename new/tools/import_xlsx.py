#!/usr/bin/env python3
"""Excel -> JSON. Запуск: python3 tools/import_xlsx.py  (нужен openpyxl)

Читает data/DuoTEC_Data_Standard_2026.xlsx и обновляет:
  data/dtm.json     30 строк ТТХ, модель = столбец
  data/dta.json     10 строк ТТХ, модуль = столбец
  data/places.json  города на карте
После импорта пересоберите сайт: node tools/build.mjs
"""
import json, re, sys
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/DuoTEC_Data_Standard_2026.xlsx"
wb = openpyxl.load_workbook(SRC, data_only=True)

# Правки владельца от 01.01.2027: в таблице Excel пока прежние формулировки
FIX = {
    "Базовый 2G": "GNSS-трекер с Bluetooth-шлюзом, 2G",
    "Базовый 4G": "GNSS-трекер с Bluetooth-шлюзом, LTE",
    "Бюджетный 4G-флагман": "LTE-терминал с CAN и RS-485",
    "Младший 4G CAN": "LTE-терминал с шиной CAN FD",
    "Средний 4G CAN": "Двухшинный LTE-терминал CAN FD",
    "Топ-флагман 4G CAN FD": "Мультишинный телематический контроллер, 3× CAN FD",
    "Автономный маяк-закладка": "Автономный LPWAN-маяк скрытой установки",
    "DTA BWS": "DTA BAS",
    "RS-485 + BLE 5.0": "RS-485, частотный, аналоговый, BLE 5.0",
    "Бесконтактное чтение CAN без нарушения изоляции": "Беспроводной считыватель данных CAN-шины",
    "До 2 линий CAN одновременно": "До 3 линий CAN одновременно"
}

def grid(name):
    rows = [[("" if c is None else str(c).strip().replace("подъема", "подъёма").replace("DuoTec", "DuoTEC").replace("X-Line", "X series").replace("защиты и температуры", "защиты и температура").replace("подъёма кузова, стрелы, угла", "подъёма кузова и стрелы, угла наклона").replace("Беспроводной контроль топлива без кабеля", "Контроль уровня топлива по Bluetooth, без кабеля").replace("Высокоточный контроль холодовой цепи", "Точный контроль температуры в холодовой цепи").replace("Детекция помех GPS/ГЛОНАСС", "Обнаружение помех GPS / ГЛОНАСС").replace("р/сут", "раза в сутки").replace("2.4 ГГц", "2,4 ГГц")) for c in r] for r in wb[name].iter_rows(values_only=True)]
    rows = [[FIX.get(c, c) for c in r] for r in rows]
    for r in rows:   # у DTA BCS связь с трекером беспроводная
        for i, c in enumerate(r):
            if c == "CAN / RS-485":
                r[i] = "BLE / RS-485"
    return [r for r in rows if any(r)]

def dump(name, obj):
    (ROOT / "data" / name).write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

def keep(name, key, items):
    """Описание, фото и SKU в Excel нет: берём их из прежнего файла"""
    p = ROOT / "data" / name
    was = {m["id"]: m for m in json.loads(p.read_text(encoding="utf-8"))[key]} if p.exists() else {}
    for m in items:
        m.update({k: x for k, x in was.get(m["id"], {}).items() if k not in m})
    return items

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

# --- Трекеры ---
g = grid("1_Трекеры_DTM")
rows = [{"group": re.sub(r"^[IVX]+\.\s*", "", r[1]), "name": r[2]} for r in g[1:]]
models = []
for c, head in enumerate(g[0][3:], 3):
    name = head.split("(")[0].strip()
    if not name or "/" in name:      # «DTM A / B / C» это пример столбца, модели серий лежат в legacy.json
        continue
    key = name.replace("DTM ", "")
    series = "X" if key.upper().startswith("X") else key[0]
    models.append({"id": slug(name), "name": name, "series": series, "values": [r[c] or "—" for r in g[1:]]})
if len(rows) != 30:
    sys.exit(f"В листе трекеров {len(rows)} строк, по стандарту должно быть 30")
dump("dtm.json", {"rows": rows, "models": keep("dtm.json", "models", models)})

# --- Модули ---
g = grid("2_Модули_DTA")
mods = []
for c, head in enumerate(g[0][2:], 2):
    name = head.split("(")[0].strip()
    name = FIX.get(name, name)
    if not name or name.startswith("Модуль №"):   # незаполненный резервный столбец
        continue
    mods.append({"id": slug(name.replace("ДУТ", "dut")), "name": name, "values": [r[c] or "—" for r in g[1:]]})
dump("dta.json", {"rows": [r[1] for r in g[1:]], "modules": keep("dta.json", "modules", mods)})

# --- Карта ---
coords = json.loads((ROOT / "data/coords.json").read_text(encoding="utf-8"))
places, missing = [], []
for region, country, city, role, show in grid("3_Карта_покрытия")[1:]:
    if show.lower() != "да":
        continue
    if city not in coords:
        missing.append(city)
        continue
    lat, lon = coords[city]
    places.append({"region": region, "country": country, "city": city, "role": role, "lat": lat, "lon": lon})
dump("places.json", places)
print(f"Трекеров: {len(models)}, модулей: {len(mods)}, городов: {len(places)}")
if missing:
    sys.exit("Нет координат, добавьте в data/coords.json: " + ", ".join(missing))
