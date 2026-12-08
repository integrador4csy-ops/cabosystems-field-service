import json

with open('c:/cabosystems-field-service/parsed_employees.json', encoding='utf-8') as f:
    employees = json.load(f)

def parse_time(t_str):
    if not t_str or t_str == '-':
        return None
    try:
        parts = t_str.split(':')
        return int(parts[0]) * 60 + int(parts[1])
    except:
        return None

def format_duration(minutes):
    if minutes is None or minutes <= 0:
        return '-'
    h = minutes // 60
    m = minutes % 60
    return f"{h}h{m}min"

for emp in employees:
    name = f"{emp['nombre']} {emp['apellido']}"
    dept = emp['departamento'].lower()
    
    # Determine scheduled exit time in minutes from midnight
    if 'limpieza' in name.lower() or 'maria martinez' in name.lower():
        sched_exit = 10 * 60 # 10:00 AM
    elif 'administracion' in dept:
        sched_exit = 18 * 60 + 35 # 18:35 (6:35 PM)
    else:
        # Operaciones / Tecnicos
        sched_exit = 17 * 60 + 35 # 17:35 (5:35 PM)

    for r in emp['rows']:
        # 1. Break duration: bEnd - bStart
        start_min = parse_time(r['bStart'])
        end_min = parse_time(r['bEnd'])
        if start_min is not None and end_min is not None and end_min > start_min:
            r['pause'] = format_duration(end_min - start_min)
        else:
            r['pause'] = '-'

        # 2. Tiempo extra: exit - sched_exit (if exit > sched_exit)
        exit_min = parse_time(r['exit'])
        if exit_min is not None and exit_min > sched_exit:
            r['ot'] = format_duration(exit_min - sched_exit)
        else:
            r['ot'] = '-' # "si salio a las puras a 5:35 o antes no pongas nada en ese campo"

print("Sample check for Carlos Jesus (Operaciones, exit habitual 17:35):")
for r in employees[0]['rows'][:5]:
    print(r['date'], 'Exit:', r['exit'], 'Tiempo extra:', r['ot'], 'Break:', r['pause'])

print("\nSample check for Maria Martinez (Limpieza, exit habitual 10:00):")
for r in employees[9]['rows'][:5]:
    print(r['date'], 'Exit:', r['exit'], 'Tiempo extra:', r['ot'], 'Break:', r['pause'])

print("\nSample check for Martha Patricia (Administracion, exit habitual 18:35):")
for r in employees[11]['rows'][:5]:
    print(r['date'], 'Exit:', r['exit'], 'Tiempo extra:', r['ot'], 'Break:', r['pause'])
