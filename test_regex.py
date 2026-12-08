# Test JS-like parser
import re

text_sample = """
Resumen deasistencia de personas
ID: 04
Apellido :Fregoso Zapata Nombre:Carlos Jesus
Departamento :Cabo Systems>Operaciones
Fecha
Grabación de asistencia
Normal Duración de las horasextras Duración de la pausa Estado de asistencia
Registro de entrada Inicio del descanso Fin del descanso Registrarsalida
Martes 2026-11-17 07:17 13:42 14:43 18:18 9h59min 0h0min 1h1min LE
Miércoles 2026-11-18 07:17 13:26 14:26 18:03 9h46min 0h0min 1h0min LE
Jueves 2026-11-19 07:17 - - 18:00 10h42min 0h0min 0h0min LE
Viernes 2026-11-20 07:30 - - 18:26 10h55min 0h0min 0h0min LE
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 13:50 14:54 17:36 9h0min 0h0min 1h4min LE
Martes 2026-11-24 07:08 - - 17:38 10h30min 0h0min 0h0min E
Miércoles 2026-11-25 07:16 - - - 0h0min 0h0min 0h0min A
ID: 4305174633
Apellido :Collins Carrillo Nombre:Alessandra
Departamento :Cabo Systems>Operaciones
Fecha
Grabación de asistencia
Normal Duración de las horasextras Duración de la pausa Estado de asistencia
Registro de entrada Inicio del descanso Fin del descanso Registrarsalida
Martes 2026-11-17 - - - - 0h0min 0h0min 0h0min A
Miércoles 2026-11-18 - - - - 0h0min 0h0min 0h0min A
Jueves 2026-11-19 06:55 13:13 14:08 17:37 9h46min 0h0min 0h55min E
Viernes 2026-11-20 06:59 13:40 14:37 17:37 9h41min 0h0min 0h56min E
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 13:15 14:15 17:37 9h5min 0h0min 1h0min LE
Martes 2026-11-24 06:56 13:33 14:23 17:37 9h51min 0h0min 0h49min E
Miércoles 2026-11-25 06:54 - - - 0h0min 0h0min 0h0min A
"""

def parse_attendance_text(full_text):
    employees = []
    current_emp = None
    
    lines = full_text.split('\n')
    for raw_line in lines:
        line = raw_line.strip()
        if not line:
            continue
            
        # Check for ID:
        id_match = re.search(r'ID\s*:\s*([0-9]+)', line, re.IGNORECASE)
        if id_match:
            if current_emp:
                employees.append(current_emp)
            current_emp = {
                'id': id_match.group(1),
                'nombre': '',
                'apellido': '',
                'departamento': 'Cabo Systems / Operaciones',
                'rows': []
            }
            # The line might also contain Apellido and Nombre on the same line
            line_after = line[id_match.end():]
        else:
            line_after = line

        if current_emp:
            if 'Apellido' in line and 'Nombre' in line:
                # E.g.: Apellido :Collins Carrillo Nombre:Alessandra
                ap_match = re.search(r'Apellido\s*:\s*([^:]+?)\s+Nombre\s*:\s*(.+)', line, re.IGNORECASE)
                if ap_match:
                    current_emp['apellido'] = ap_match.group(1).strip()
                    current_emp['nombre'] = ap_match.group(2).strip()
                else:
                    parts = line.split('Nombre')
                    current_emp['apellido'] = parts[0].replace('Apellido', '').replace(':', '').strip()
                    current_emp['nombre'] = parts[1].replace(':', '').strip() if len(parts) > 1 else '-'
            elif 'Departamento' in line:
                depto = re.sub(r'Departamento\s*:\s*', '', line, flags=re.IGNORECASE).strip()
                depto = depto.replace('>', ' / ')
                current_emp['departamento'] = depto
            else:
                # Check for day row
                day_match = re.match(r'^(Lunes|Martes|Mi[ée]rcoles|Jueves|Viernes|S[áa]bado|Domingo)\s+(\d{4}-\d{2}-\d{2})\s*(.*)', line, re.IGNORECASE)
                if day_match:
                    day_name = day_match.group(1)
                    date_val = day_match.group(2)
                    rest = day_match.group(3).strip()
                    tokens = rest.split()
                    # We expect: entry, bStart, bEnd, exit, norm, ot, pause, status
                    entry = tokens[0] if len(tokens) > 0 else '-'
                    b_start = tokens[1] if len(tokens) > 1 else '-'
                    b_end = tokens[2] if len(tokens) > 2 else '-'
                    exit_t = tokens[3] if len(tokens) > 3 else '-'
                    norm = tokens[4] if len(tokens) > 4 else '0h0min'
                    ot = tokens[5] if len(tokens) > 5 else '0h0min'
                    pause = tokens[6] if len(tokens) > 6 else '0h0min'
                    status = tokens[7] if len(tokens) > 7 else ('NS' if 'Sábado' in day_name or 'Domingo' in day_name else 'A')
                    
                    is_weekend = bool(re.search(r'S[áa]bado|Domingo', day_name, re.I))
                    current_emp['rows'].append({
                        'date': f"{day_name} {date_val}",
                        'entry': entry,
                        'bStart': b_start,
                        'bEnd': b_end,
                        'exit': exit_t,
                        'norm': norm,
                        'ot': ot,
                        'pause': pause,
                        'status': status,
                        'weekend': is_weekend
                    })

    if current_emp:
        employees.append(current_emp)
    return employees

res = parse_attendance_text(text_sample)
print(f"Parsed {len(res)} employees")
for e in res:
    print(e['id'], e['nombre'], e['apellido'], e['departamento'], f"{len(e['rows'])} rows")
