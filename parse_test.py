# Parse all 21 employees from OCR
import json

raw_data = """
ID: 04
Apellido :Fregoso Zapata Nombre:Carlos Jesus
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 07:17 13:42 14:43 18:18 9h59min 0h0min 1h1min LE
Miércoles 2026-11-18 07:17 13:26 14:26 18:03 9h46min 0h0min 1h0min LE
Jueves 2026-11-19 07:17 - - 18:00 10h42min 0h0min 0h0min LE
Viernes 2026-11-20 07:30 - - 18:26 10h55min 0h0min 0h0min LE
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 13:50 14:54 17:36 9h0min 0h0min 1h4min LE
Martes 2026-11-24 07:08 - - 17:38 10h30min 0h0min 0h0min E
Miércoles 2026-11-25 07:16 - - - 0h0min 0h0min 0h0min A
---
ID: 4305174633
Apellido :Collins Carrillo Nombre:Alessandra
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 - - - - 0h0min 0h0min 0h0min A
Miércoles 2026-11-18 - - - - 0h0min 0h0min 0h0min A
Jueves 2026-11-19 06:55 13:13 14:08 17:37 9h46min 0h0min 0h55min E
Viernes 2026-11-20 06:59 13:40 14:37 17:37 9h41min 0h0min 0h56min E
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 13:15 14:15 17:37 9h5min 0h0min 1h0min LE
Martes 2026-11-24 06:56 13:33 14:23 17:37 9h51min 0h0min 0h49min E
Miércoles 2026-11-25 06:54 - - - 0h0min 0h0min 0h0min A
---
ID: 2059050977
Apellido :Helguera Luna Nombre:Daniel
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 07:45 - - 17:43 9h57min 0h0min 0h0min LE
Miércoles 2026-11-18 06:57 - - 18:18 11h21min 0h0min 0h0min E
Jueves 2026-11-19 07:03 - - 18:00 10h56min 0h0min 0h0min E
Viernes 2026-11-20 07:14 - - 17:47 10h33min 0h0min 0h0min LE
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:32 - - 17:39 10h7min 0h0min 0h0min LE
Martes 2026-11-24 06:56 - - 17:49 10h52min 0h0min 0h0min E
Miércoles 2026-11-25 06:53 - - - 0h0min 0h0min 0h0min A
---
ID: 2702691904
Apellido :Belmonte Cabrera Nombre:Hector Aaron
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 06:48 - - 18:18 11h29min 0h0min 0h0min E
Miércoles 2026-11-18 06:56 - - 18:03 11h7min 0h0min 0h0min E
Jueves 2026-11-19 06:55 - - 18:00 11h5min 0h0min 0h0min E
Viernes 2026-11-20 06:59 - - 17:47 10h47min 0h0min 0h0min E
Sábado 2026-11-21 06:45 - - 15:11 8h25min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:30 - - 17:39 10h8min 0h0min 0h0min LE
Martes 2026-11-24 06:48 - - 18:53 12h5min 0h0min 0h0min E
Miércoles 2026-11-25 06:51 - - - 0h0min 0h0min 0h0min A
---
ID: 3626550154
Apellido :Flores Tapia Nombre:Luis Eduardo
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 07:02 - - 17:44 10h42min 0h0min 0h0min E
Miércoles 2026-11-18 07:04 - - 17:40 10h35min 0h0min 0h0min E
Jueves 2026-11-19 07:05 - - 18:00 10h54min 0h0min 0h0min E
Viernes 2026-11-20 06:59 - - 17:45 10h46min 0h0min 0h0min E
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 - - 17:43 10h12min 0h0min 0h0min LE
Martes 2026-11-24 06:48 - - 17:38 10h50min 0h0min 0h0min E
Miércoles 2026-11-25 06:51 - - - 0h0min 0h0min 0h0min A
---
ID: 3914676311
Apellido :Salas Ruiz Nombre:Juan Jose
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 07:51 - - 17:43 9h52min 0h0min 0h0min LE
Miércoles 2026-11-18 07:31 - - 17:35 10h4min 0h0min 0h0min LE
Jueves 2026-11-19 08:21 - - 17:36 9h15min 0h0min 0h0min LE
Viernes 2026-11-20 07:05 - - 17:37 10h32min 0h0min 0h0min E
Sábado 2026-11-21 07:02 - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 - - 17:41 10h9min 0h0min 0h0min LE
Martes 2026-11-24 06:56 - - - 0h0min 0h0min 0h0min A
Miércoles 2026-11-25 08:23 - - - 0h0min 0h0min 0h0min A
---
ID: 4130725062
Apellido :Martínez Martinez Nombre:Eduardo
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 06:55 - - 17:35 10h39min 0h0min 0h0min E
Miércoles 2026-11-18 06:56 - - 17:48 10h52min 0h0min 0h0min E
Jueves 2026-11-19 06:55 - - 17:42 10h46min 0h0min 0h0min E
Viernes 2026-11-20 06:59 - - - 0h0min 0h0min 0h0min A
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 - - - - 0h0min 0h0min 0h0min A
Martes 2026-11-24 - - - - 0h0min 0h0min 0h0min A
Miércoles 2026-11-25 - - - - 0h0min 0h0min 0h0min A
---
ID: 4412745511
Apellido :Garcia Rivera Nombre:Sebastian
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 06:52 15:14 16:12 17:35 9h44min 0h0min 0h58min E
Miércoles 2026-11-18 07:44 - - 17:35 9h51min 0h0min 0h0min LE
Jueves 2026-11-19 07:09 - - 18:00 10h50min 0h0min 0h0min E
Viernes 2026-11-20 08:37 - - 17:38 9h1min 0h0min 0h0min LE
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:49 - - 17:35 9h45min 0h0min 0h0min LE
Martes 2026-11-24 08:58 - - 17:35 8h36min 0h0min 0h0min LE
Miércoles 2026-11-25 07:08 - - - 0h0min 0h0min 0h0min A
---
ID: 5213484775
Apellido :Sandoval Castro Nombre:Gerardo
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 08:17 - - 17:44 9h27min 0h0min 0h0min W
Miércoles 2026-11-18 08:31 13:29 14:16 18:20 9h48min 0h0min 0h46min W
Jueves 2026-11-19 17:52 - - - 0h0min 0h0min 0h0min W
Viernes 2026-11-20 09:05 - - 17:50 8h45min 0h0min 0h0min W
Sábado 2026-11-21 07:00 - - 23:00 16h0min 0h0min 0h0min W
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 08:40 13:53 15:06 17:43 9h2min 0h0min 1h13min W
Martes 2026-11-24 08:30 - - 19:49 11h18min 0h0min 0h0min W
Miércoles 2026-11-25 08:47 - - 08:47 0h0min 0h0min 0h0min W
---
ID: 6332086034
Apellido :Martinez Garcia Nombre:Maria
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 06:50 - - 09:58 3h8min 0h0min 0h0min E
Miércoles 2026-11-18 06:56 - - 10:03 3h6min 0h0min 0h0min W
Jueves 2026-11-19 06:55 - - 09:56 3h0min 0h0min 0h0min E
Viernes 2026-11-20 06:59 - - 10:01 3h1min 0h0min 0h0min W
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min NS
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 - - 09:58 2h26min 0h0min 0h0min LE
Martes 2026-11-24 06:48 - - 10:05 3h16min 0h0min 0h0min W
Miércoles 2026-11-25 06:51 - - 09:54 3h2min 0h0min 0h0min E
---
ID: 2144038024
Apellido :Cruz Higuera Nombre:Maximo Alejandro
Departamento :Cabo Systems>Operaciones
Martes 2026-11-17 07:07 13:11 14:12 17:39 9h32min 0h0min 1h0min E
Miércoles 2026-11-18 07:09 13:16 14:11 17:40 9h36min 0h0min 0h54min E
Jueves 2026-11-19 07:11 13:09 14:01 17:37 9h33min 0h0min 0h52min LE
Viernes 2026-11-20 07:02 - - 17:41 10h38min 0h0min 0h0min E
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 13:11 14:06 17:36 9h10min 0h0min 0h54min LE
Martes 2026-11-24 07:10 - - 17:38 10h28min 0h0min 0h0min LE
Miércoles 2026-11-25 07:04 - - - 0h0min 0h0min 0h0min A
---
ID: 5806582884
Apellido :Verdugo Olivas Nombre:Martha Patricia
Departamento :Cabo Systems>Administracion
Martes 2026-11-17 07:55 14:11 15:14 19:16 11h21min 0h0min 1h3min E
Miércoles 2026-11-18 07:59 14:08 15:13 21:14 13h14min 0h0min 1h4min E
Jueves 2026-11-19 08:00 14:00 15:05 19:06 11h5min 0h0min 1h4min E
Viernes 2026-11-20 08:06 14:11 15:19 20:06 12h0min 0h0min 1h7min E
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min NS
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 08:00 13:59 15:13 18:41 10h41min 0h0min 1h14min E
Martes 2026-11-24 - 14:04 15:08 - 0h0min 0h0min 1h4min A
Miércoles 2026-11-25 - - - - 0h0min 0h0min 0h0min A
---
ID: 5959259315
Apellido :Palomares Dominguez Nombre:Cinthya Carolina
Departamento :Cabo Systems>Administracion
Martes 2026-11-17 13:45 - - 22:32 8h47min 0h0min 0h0min W
Miércoles 2026-11-18 - - - - 0h0min 0h0min 0h0min W
Jueves 2026-11-19 10:00 14:08 14:58 14:58 4h58min 0h0min 0h50min W
Viernes 2026-11-20 - - - - 0h0min 0h0min 0h0min W
Sábado 2026-11-21 07:00 - - 23:00 16h0min 0h0min 0h0min W
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 - - - - 0h0min 0h0min 0h0min W
Martes 2026-11-24 14:03 14:03 14:41 19:13 5h10min 0h0min 0h37min W
Miércoles 2026-11-25 - - - - 0h0min 0h0min 0h0min W
---
ID: 6600112972
Apellido :Fregoso Torres Nombre:Juan Carlos
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 07:17 - - 18:58 11h41min 0h0min 0h0min LE
Miércoles 2026-11-18 07:16 - - 18:04 10h47min 0h0min 0h0min LE
Jueves 2026-11-19 07:17 - - 18:30 11h13min 0h0min 0h0min LE
Viernes 2026-11-20 07:30 - - 18:29 10h58min 0h0min 0h0min LE
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 - - - - 0h0min 0h0min 0h0min A
Martes 2026-11-24 - - - - 0h0min 0h0min 0h0min A
Miércoles 2026-11-25 - - - - 0h0min 0h0min 0h0min A
---
ID: 6930829505
Apellido :Guzman Guzman Nombre:Jose Luis
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 06:48 - - 18:58 12h9min 0h0min 0h0min E
Miércoles 2026-11-18 07:07 - - 21:04 13h57min 0h0min 0h0min E
Jueves 2026-11-19 07:06 - - 20:37 13h31min 0h0min 0h0min E
Viernes 2026-11-20 07:02 - - 20:55 13h52min 0h0min 0h0min E
Sábado 2026-11-21 07:05 - - 17:32 10h26min 0h0min 0h0min E
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 - - 18:05 10h33min 0h0min 0h0min LE
Martes 2026-11-24 06:52 - - 18:55 12h3min 0h0min 0h0min E
Miércoles 2026-11-25 07:06 - - - 0h0min 0h0min 0h0min A
---
ID: 1134169221
Apellido :Jacome Martinez Nombre:Gerardo
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 - - - - 0h0min 0h0min 0h0min A
Miércoles 2026-11-18 - - - - 0h0min 0h0min 0h0min A
Jueves 2026-11-19 07:17 - - 18:30 11h12min 0h0min 0h0min LE
Viernes 2026-11-20 07:30 - - 18:29 10h59min 0h0min 0h0min LE
Sábado 2026-11-21 07:06 - - 17:31 10h25min 0h0min 0h0min E
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:31 - - 17:35 10h4min 0h0min 0h0min LE
Martes 2026-11-24 07:08 - - 17:36 10h27min 0h0min 0h0min E
Miércoles 2026-11-25 07:15 - - - 0h0min 0h0min 0h0min A
---
ID: 1329406909
Apellido :Norzagaray Ruiz Nombre:Pedro Luis
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 06:56 - - 17:36 10h39min 0h0min 0h0min E
Miércoles 2026-11-18 06:57 - - 17:36 10h39min 0h0min 0h0min E
Jueves 2026-11-19 06:56 - - 17:36 10h39min 0h0min 0h0min E
Viernes 2026-11-20 07:00 - - 17:36 10h36min 0h0min 0h0min E
Sábado 2026-11-21 06:45 - - 13:50 7h4min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 - - - - 0h0min 0h0min 0h0min A
Martes 2026-11-24 06:55 - - 17:48 10h52min 0h0min 0h0min E
Miércoles 2026-11-25 06:53 - - - 0h0min 0h0min 0h0min A
---
ID: 1753104336
Apellido :Hernandez Lopez Nombre:Samuel
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 08:21 - - 17:35 9h14min 0h0min 0h0min LE
Miércoles 2026-11-18 07:45 - - 17:36 9h50min 0h0min 0h0min LE
Jueves 2026-11-19 08:16 - - 17:37 9h21min 0h0min 0h0min LE
Viernes 2026-11-20 - - - - 0h0min 0h0min 0h0min A
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 08:14 - - 17:35 9h20min 0h0min 0h0min LE
Martes 2026-11-24 07:37 - - 17:42 10h4min 0h0min 0h0min LE
Miércoles 2026-11-25 07:28 - - - 0h0min 0h0min 0h0min A
---
ID: 2327288175
Apellido :Martinez Gil Nombre:Jesus Roberto
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 06:48 - - 17:35 10h46min 0h0min 0h0min E
Miércoles 2026-11-18 06:56 - - 21:02 14h5min 0h0min 0h0min E
Jueves 2026-11-19 06:55 - - 17:36 10h41min 0h0min 0h0min E
Viernes 2026-11-20 06:59 - - 17:43 10h43min 0h0min 0h0min E
Sábado 2026-11-21 06:46 - - 13:54 7h7min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:30 - - 17:35 10h4min 0h0min 0h0min LE
Martes 2026-11-24 06:55 - - 17:35 10h40min 0h0min 0h0min E
Miércoles 2026-11-25 06:51 - - - 0h0min 0h0min 0h0min A
---
ID: 2238172961
Apellido :Sierra Robledo Nombre:Mariann Yamilet
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 - - - - 0h0min 0h0min 0h0min A
Miércoles 2026-11-18 07:19 - - 21:03 13h44min 0h0min 0h0min LE
Jueves 2026-11-19 07:12 - - 20:35 13h23min 0h0min 0h0min LE
Viernes 2026-11-20 08:03 - - 18:23 10h19min 0h0min 0h0min LE
Sábado 2026-11-21 07:13 - - 17:31 10h17min 0h0min 0h0min LE
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:33 - - 18:02 10h29min 0h0min 0h0min LE
Martes 2026-11-24 07:00 - - 17:37 10h36min 0h0min 0h0min E
Miércoles 2026-11-25 07:26 - - - 0h0min 0h0min 0h0min A
---
ID: 5454892247
Apellido :Cosme Garcia Nombre:Gerson
Departamento :Cabo Systems>Tecnicos
Martes 2026-11-17 07:17 - - 18:14 10h57min 0h0min 0h0min LE
Miércoles 2026-11-18 07:05 - - 17:36 10h31min 0h0min 0h0min E
Jueves 2026-11-19 07:11 - - 17:44 10h32min 0h0min 0h0min LE
Viernes 2026-11-20 07:00 - - 18:25 11h24min 0h0min 0h0min E
Sábado 2026-11-21 - - - - 0h0min 0h0min 0h0min A
Domingo 2026-11-22 - - - - 0h0min 0h0min 0h0min NS
Lunes 2026-11-23 07:32 - - 18:02 10h29min 0h0min 0h0min LE
Martes 2026-11-24 06:54 - - 17:37 0h0min 0h0min 0h0min E
Miércoles 2026-11-25 06:57 - - - 0h0min 0h0min 0h0min A
"""

blocks = raw_data.strip().split('---')
employees = []

for block in blocks:
    lines = [l.strip() for l in block.strip().split('\n') if l.strip()]
    emp = {}
    rows = []
    for line in lines:
        if line.startswith('ID:'):
            emp['id'] = line.replace('ID:', '').strip()
        elif 'Apellido' in line and 'Nombre' in line:
            # Apellido :Fregoso Zapata Nombre:Carlos Jesus
            parts = line.split('Nombre:')
            emp['apellido'] = parts[0].replace('Apellido', '').replace(':', '').strip()
            emp['nombre'] = parts[1].strip() if len(parts) > 1 else '-'
        elif line.startswith('Departamento'):
            depto = line.replace('Departamento', '').replace(':', '').strip()
            depto = depto.replace('>', ' / ')
            emp['departamento'] = depto
        else:
            # Row line
            tokens = line.split()
            if len(tokens) >= 9:
                day_name = tokens[0]
                date_str = tokens[1]
                full_date = f"{day_name} {date_str}"
                entry = tokens[2]
                b_start = tokens[3]
                b_end = tokens[4]
                exit_t = tokens[5]
                norm = tokens[6]
                ot = tokens[7]
                pause = tokens[8]
                status = tokens[9] if len(tokens) > 9 else 'A'
                is_weekend = 'Sábado' in day_name or 'Domingo' in day_name or 'Sabado' in day_name
                rows.append({
                    'date': full_date,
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
    emp['periodo'] = '17/11/2026 – 25/11/2026'
    emp['rows'] = rows
    employees.append(emp)

print(f"Parsed {len(employees)} employees successfully.")
with open('c:/cabosystems-field-service/parsed_employees.json', 'w', encoding='utf-8') as f:
    json.dump(employees, f, ensure_ascii=False, indent=2)
