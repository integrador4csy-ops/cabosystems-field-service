import json
import base64
import os
import subprocess

# 1. Official Cabo Systems Logo as base64
with open('c:/cabosystems-field-service/cabo_systems_logo.png', 'rb') as f:
    logo_b64 = 'data:image/png;base64,' + base64.b64encode(f.read()).decode('utf-8')

# 2. Parsed employees dataset
with open('c:/cabosystems-field-service/parsed_employees.json', encoding='utf-8') as f:
    employees = json.load(f)

# 3. High-res photos (600x800 Lanczos-4, 100% natural, smooth anti-aliased)
current_photo_map = {
    0: 'photo_1.jpg',   # Carlos Jesus (current photo with orange shirt from PDF 2)
    1: 'photo_2.jpg',   # Alessandra
    2: 'photo_3.jpg',   # Daniel
    3: 'photo_4.jpg',   # Hector Aaron
    4: 'photo_5.jpg',   # Luis Eduardo
    5: 'photo_6.jpg',   # Juan Jose
    6: 'photo_7.jpg',   # Eduardo Martínez
    7: 'photo_8.jpg',   # Sebastian
    8: 'photo_9.jpg',   # Gerardo Sandoval
    9: 'photo_10.jpg',  # Maria Martinez
    10: None,           # Maximo (no photo)
    11: 'photo_11.jpg', # Martha Patricia
    12: 'photo_12.jpg', # Cinthya Carolina
    13: 'photo_13.jpg', # Juan Carlos
    14: 'photo_14.jpg', # Jose Luis Guzman
    15: 'photo_15.jpg', # Gerardo Jacome
    16: 'photo_16.jpg', # Pedro Luis Norzagaray
    17: 'photo_17.jpg', # Samuel Hernandez
    18: 'photo_18.jpg', # Jesus Roberto Martinez
    19: 'photo_19.jpg', # Mariann Yamilet Sierra
    20: None            # Gerson Cosme (no photo)
}

def get_highres_photo_b64(filename):
    if not filename:
        return None
    path = os.path.join('c:/cabosystems-field-service/smooth_highres_photos', filename)
    if os.path.exists(path):
        with open(path, 'rb') as f:
            return 'data:image/jpeg;base64,' + base64.b64encode(f.read()).decode('utf-8')
    return None

def generate_avatar(name):
    initials = "".join([n[0] for n in name.split() if n])[:2].upper()
    return f'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100" viewBox="0 0 80 100"><rect width="100%" height="100%" fill="%23f8fafc"/><circle cx="40" cy="38" r="18" fill="%23cbd5e1"/><path d="M 15 90 C 15 65, 65 65, 65 90 Z" fill="%23cbd5e1"/><text x="50%" y="62%" text-anchor="middle" fill="%23475569" font-size="14" font-family="sans-serif" font-weight="bold">{initials}</text></svg>'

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

# Assign photos and calculate Duración de break & Tiempo extra
for i, emp in enumerate(employees):
    filename = current_photo_map.get(i)
    b64 = get_highres_photo_b64(filename)
    emp['photo'] = b64 if b64 else generate_avatar(emp['nombre'])
    
    full_name = f"{emp['nombre']} {emp['apellido']}".lower()
    dept = emp['departamento'].lower()
    
    # Determine scheduled exit:
    if 'limpieza' in full_name or 'maria martinez' in full_name:
        sched_exit = 10 * 60 # 10:00 AM
    elif 'administracion' in dept:
        sched_exit = 18 * 60 + 35 # 18:35 (6:35 PM)
    else:
        # Operaciones / Tecnicos
        sched_exit = 17 * 60 + 35 # 17:35 (5:35 PM)
    
    for r in emp['rows']:
        # 1. Duración de break: bEnd - bStart
        start_min = parse_time(r.get('bStart'))
        end_min = parse_time(r.get('bEnd'))
        if start_min is not None and end_min is not None and end_min > start_min:
            r['pause'] = format_duration(end_min - start_min)
        else:
            r['pause'] = '-'
            
        # 2. Tiempo extra: exit - sched_exit (if exit > sched_exit)
        exit_min = parse_time(r.get('exit'))
        if exit_min is not None and exit_min > sched_exit:
            r['ot'] = format_duration(exit_min - sched_exit)
        else:
            r['ot'] = '-'

total_pages = len(employees)
sheets_html = []

for idx, emp in enumerate(employees):
    page_num = idx + 1
    rows_html = []
    for row in emp['rows']:
        weekend_class = 'row-weekend' if row.get('weekend') else ''
        rows_html.append(f"""
          <tr class="{weekend_class}">
            <td class="col-date">{row['date']}</td>
            <td>{row['entry']}</td>
            <td>{row['bStart']}</td>
            <td>{row['bEnd']}</td>
            <td>{row['exit']}</td>
            <td>{row['norm']}</td>
            <td>{row['ot']}</td>
            <td>{row['pause']}</td>
            <td class="col-status">{row['status']}</td>
          </tr>
        """)
    
    rows_str = "".join(rows_html)

    sheet = f"""
    <div class="page-container">
      <div class="sheet-wrapper">
        <!-- Header with Official Cabo Systems Logo -->
        <div class="sheet-header">
          <div class="logo-box">
            <img src="{logo_b64}" alt="Cabo Systems" class="official-cabo-logo">
          </div>

          <div class="sheet-header-right">
            <div class="sheet-main-title">Resumen de asistencia de personas</div>
            <div class="sheet-period">Periodo: {emp.get('periodo', '17/11/2026 – 25/11/2026')}</div>
          </div>
        </div>

        <!-- Orange divider -->
        <div class="orange-divider"></div>

        <!-- Compact Employee Card with smaller profile photo -->
        <div class="employee-profile-card">
          <div class="employee-photo-box">
            <img src="{emp['photo']}" alt="{emp['nombre']}">
          </div>

          <table class="employee-info-table">
            <tr><th>ID</th><td>{emp['id']}</td></tr>
            <tr><th>Nombre</th><td>{emp['nombre']}</td></tr>
            <tr><th>Apellido</th><td>{emp['apellido']}</td></tr>
            <tr><th>Departamento</th><td>{emp['departamento']}</td></tr>
          </table>
        </div>

        <!-- Attendance Table -->
        <div class="attendance-table-container">
          <table class="attendance-table">
            <thead>
              <tr>
                <th rowspan="2" style="width: 22%;">Fecha</th>
                <th colspan="4" style="width: 44%;">Grabación de asistencia</th>
                <th rowspan="2" style="width: 9%;">Normal</th>
                <th rowspan="2" style="width: 9%;">Tiempo extra</th>
                <th rowspan="2" style="width: 10%;">Duración de break</th>
                <th rowspan="2" style="width: 6%;">Estado</th>
              </tr>
              <tr>
                <th style="width: 11%;">Registro de entrada</th>
                <th style="width: 11%;">Inicio de break</th>
                <th style="width: 11%;">Fin de break</th>
                <th style="width: 11%;">Registrar salida</th>
              </tr>
            </thead>
            <tbody>
              {rows_str}
            </tbody>
          </table>
        </div>

        <!-- Observaciones -->
        <div class="observations-section">
          <div class="observations-header">
            <div class="observations-accent-bar"></div>
            <span>Observaciones</span>
          </div>
          <div class="observations-body">
            <div class="ruled-line"></div>
            <div class="ruled-line"></div>
            <div class="ruled-line"></div>
            <div class="ruled-line"></div>
            <div class="ruled-line"></div>
            <div class="ruled-line"></div>
            <div class="ruled-line"></div>
            <div class="ruled-line"></div>
          </div>
        </div>

        <!-- Signature -->
        <div class="signature-container">
          <div class="signature-line"></div>
          <div class="signature-label">Firma del empleado</div>
        </div>

        <!-- Footer -->
        <footer class="sheet-footer">
          <div class="footer-brand">
            <span class="footer-dot"></span>
            <span>Cabo Systems · Reliable Home Technology</span>
          </div>
          <div>Página {page_num} de {total_pages}</div>
        </footer>
      </div>
    </div>
    """
    sheets_html.append(sheet)

full_html = f"""<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Resumen de Asistencia - Cabo Systems</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {{
      --primary-navy: #263238;
      --navy-header: #2b394a;
      --navy-border: #3b4b5e;
      --accent-orange: #e57324;
      --border-gray: #d7dde4;
      --text-main: #1e293b;
      --text-muted: #64748b;
      --text-weekend: #94a3b8;
      --font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }}

    * {{
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }}

    body {{
      font-family: var(--font-family);
      background-color: #4b5563;
      color: var(--text-main);
      -webkit-font-smoothing: antialiased;
      padding: 24px 0;
    }}

    .top-actions {{
      position: fixed;
      top: 16px;
      right: 24px;
      z-index: 1000;
      display: flex;
      gap: 10px;
    }}

    .btn-print {{
      background: #e57324;
      color: #fff;
      border: none;
      padding: 10px 20px;
      font-size: 14px;
      font-weight: 600;
      border-radius: 8px;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(0,0,0,0.3);
      transition: background 0.2s;
      display: flex;
      align-items: center;
      gap: 8px;
    }}

    .btn-print:hover {{
      background: #d06318;
    }}

    .page-container {{
      width: 100%;
      display: flex;
      justify-content: center;
      margin-bottom: 28px;
      page-break-after: always;
      break-after: page;
    }}

    .sheet-wrapper {{
      background: #ffffff;
      width: 816px; /* 8.5in at 96dpi */
      min-height: 1056px; /* 11in at 96dpi */
      padding: 38px 46px;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      box-shadow: 0 4px 24px rgba(0, 0, 0, 0.22);
    }}

    .sheet-header {{
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      margin-bottom: 10px;
    }}

    .logo-box {{
      display: flex;
      align-items: center;
    }}

    .official-cabo-logo {{
      height: 48px;
      width: auto;
      max-width: 180px;
      object-fit: contain;
    }}

    .sheet-header-right {{
      text-align: right;
    }}

    .sheet-main-title {{
      font-size: 21.5px;
      font-weight: 700;
      color: #2b394a;
      letter-spacing: -0.01em;
    }}

    .sheet-period {{
      font-size: 13.5px;
      color: #64748b;
      margin-top: 3px;
    }}

    .orange-divider {{
      height: 1.5px;
      background: #e57324;
      width: 100%;
      margin-bottom: 16px;
    }}

    /* COMPACT PROFILE CARD WITH SMALLER PHOTO (78px x 98px) & SMOOTH HIGH RES */
    .employee-profile-card {{
      display: grid;
      grid-template-columns: 78px 1fr;
      margin-bottom: 16px;
      border: 1px solid var(--border-gray);
      background: #ffffff;
      width: 100%;
    }}

    .employee-photo-box {{
      border-right: 1px solid var(--border-gray);
      height: 98px;
      background: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      padding: 0;
    }}

    .employee-photo-box img {{
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      image-rendering: auto;
    }}

    .employee-info-table {{
      width: 100%;
      border-collapse: collapse;
    }}

    .employee-info-table tr {{
      border-bottom: 1px solid var(--border-gray);
      height: 24.5px;
    }}

    .employee-info-table tr:last-child {{
      border-bottom: none;
    }}

    .employee-info-table th {{
      width: 125px;
      padding: 3px 12px;
      text-align: left;
      font-size: 11.5px;
      font-weight: 700;
      color: #1e293b;
      border-right: 1px solid var(--border-gray);
    }}

    .employee-info-table td {{
      padding: 3px 12px;
      font-size: 11.5px;
      color: #334155;
      font-weight: 500;
    }}

    /* ATTENDANCE TABLE */
    .attendance-table-container {{
      width: 100%;
      margin-bottom: 18px;
    }}

    .attendance-table {{
      width: 100%;
      border-collapse: collapse;
      border: 1px solid var(--navy-header);
    }}

    .attendance-table thead th {{
      background: var(--navy-header);
      color: #ffffff;
      font-size: 10.5px;
      font-weight: 600;
      padding: 5px 4px;
      text-align: center;
      vertical-align: middle;
      border: 1px solid var(--navy-border);
      line-height: 1.25;
    }}

    .attendance-table tbody tr {{
      border-bottom: 1px solid var(--border-gray);
      height: 24px;
    }}

    .attendance-table tbody td {{
      padding: 3px 4px;
      font-size: 10.5px;
      color: #334155;
      text-align: center;
      vertical-align: middle;
      border-right: 1px solid var(--border-gray);
    }}

    .attendance-table tbody td:last-child {{
      border-right: none;
    }}

    .attendance-table tbody td.col-date {{
      text-align: left;
      padding-left: 10px;
      font-weight: 500;
      color: #1e293b;
    }}

    .attendance-table tbody tr.row-weekend td {{
      color: #94a3b8;
    }}

    .attendance-table tbody td.col-status {{
      font-weight: 500;
      font-size: 10px;
    }}

    /* OBSERVACIONES SECTION */
    .observations-section {{
      width: 100%;
      border: 1px solid var(--border-gray);
      margin-bottom: 24px;
    }}

    .observations-header {{
      background: #2b394a;
      color: #ffffff;
      padding: 5px 12px;
      font-size: 11px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
    }}

    .observations-accent-bar {{
      width: 3.5px;
      height: 12px;
      background: #e57324;
      border-radius: 1px;
    }}

    .observations-body {{
      padding: 4px 12px 10px 12px;
      min-height: 155px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }}

    .ruled-line {{
      width: 100%;
      height: 1px;
      border-bottom: 1px solid #e2e8f0;
      margin-top: 18px;
    }}

    /* SIGNATURE LINE */
    .signature-container {{
      margin-top: auto;
      margin-bottom: 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }}

    .signature-line {{
      width: 260px;
      border-bottom: 1px solid #1e293b;
      margin-bottom: 6px;
    }}

    .signature-label {{
      font-size: 11.5px;
      color: #334155;
      font-weight: 500;
    }}

    /* FOOTER */
    .sheet-footer {{
      border-top: 1px solid #e2e8f0;
      padding-top: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10.5px;
      color: #64748b;
    }}

    .footer-brand {{
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 500;
    }}

    .footer-dot {{
      width: 6px;
      height: 6px;
      background-color: #e57324;
      border-radius: 50%;
      display: inline-block;
    }}

    @media print {{
      body {{
        background: transparent !important;
        padding: 0 !important;
      }}
      .top-actions {{
        display: none !important;
      }}
      .page-container {{
        margin: 0 !important;
        page-break-after: always !important;
        break-after: page !important;
      }}
      .sheet-wrapper {{
        box-shadow: none !important;
        width: 100% !important;
        min-height: 100vh !important;
        padding: 34px 44px !important;
      }}
      @page {{
        size: letter portrait;
        margin: 0;
      }}
    }}
  </style>
</head>
<body>

  <div class="top-actions">
    <button class="btn-print" onclick="window.print()">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
      Guardar como PDF / Imprimir
    </button>
  </div>

  {"".join(sheets_html)}

</body>
</html>
"""

with open('c:/cabosystems-field-service/Resumen_Asistencia_Cabo_Systems.html', 'w', encoding='utf-8') as f:
    f.write(full_html)

print("Generated Resumen_Asistencia_Cabo_Systems.html successfully!")
