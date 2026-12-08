import json
import base64
import os
import subprocess

# Load parsed employees
with open('c:/cabosystems-field-service/parsed_employees.json', encoding='utf-8') as f:
    employees = json.load(f)

# Load photos
def get_photo_b64(idx):
    path = f'c:/cabosystems-field-service/extracted_photos/photo_{idx}.jpg'
    if os.path.exists(path):
        with open(path, 'rb') as f:
            return 'data:image/jpeg;base64,' + base64.b64encode(f.read()).decode('utf-8')
    return None

photo_map = {
    0: 1,   # Carlos Jesus
    1: 2,   # Alessandra
    2: 3,   # Daniel
    3: 4,   # Hector Aaron
    4: 5,   # Luis Eduardo
    5: 6,   # Juan Jose
    6: 7,   # Eduardo Martínez
    7: 8,   # Sebastian
    8: 9,   # Gerardo Sandoval
    9: 10,  # Maria Martinez
    10: None, # Maximo (no photo)
    11: 11, # Martha Patricia
    12: 12, # Cinthya Carolina
    13: 13, # Juan Carlos
    14: 14, # Jose Luis Guzman
    15: 15, # Gerardo Jacome
    16: 16, # Pedro Luis Norzagaray
    17: 17, # Samuel Hernandez
    18: 18, # Jesus Roberto Martinez
    19: 19, # Mariann Yamilet Sierra
    20: None # Gerson Cosme (no photo)
}

def generate_avatar(name):
    initials = "".join([n[0] for n in name.split() if n])[:2].upper()
    return f'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="120" height="150" viewBox="0 0 120 150"><rect width="100%" height="100%" fill="%23f8fafc"/><circle cx="60" cy="55" r="26" fill="%23cbd5e1"/><path d="M 25 130 C 25 95, 95 95, 95 130 Z" fill="%23cbd5e1"/><text x="50%" y="60%" text-anchor="middle" fill="%23475569" font-size="20" font-family="sans-serif" font-weight="bold">{initials}</text></svg>'

for i, emp in enumerate(employees):
    photo_num = photo_map.get(i)
    if photo_num:
        b64 = get_photo_b64(photo_num)
        emp['photo'] = b64 if b64 else generate_avatar(emp['nombre'])
    else:
        emp['photo'] = generate_avatar(emp['nombre'])

# Generate complete printable HTML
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
        <!-- Header -->
        <div class="sheet-header">
          <div class="logo-container">
            <div class="logo-brand-row">
              <svg class="logo-icon-svg" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" stroke="#2B394A" stroke-width="3" />
                <path d="M12 3 A 9 9 0 0 1 21 12" stroke="#E57324" stroke-width="3" stroke-linecap="round" />
              </svg>
              <div class="logo-title">Cabo Systems</div>
            </div>
            <div class="logo-subtitle">RELIABLE HOME TECHNOLOGY</div>
          </div>

          <div class="sheet-header-right">
            <div class="sheet-main-title">Resumen de asistencia de personas</div>
            <div class="sheet-period">Periodo: {emp.get('periodo', '17/11/2026 – 25/11/2026')}</div>
          </div>
        </div>

        <!-- Orange divider -->
        <div class="orange-divider"></div>

        <!-- Employee Card -->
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
                <th rowspan="2" style="width: 9%;">Horas extras</th>
                <th rowspan="2" style="width: 10%;">Duración de la pausa</th>
                <th rowspan="2" style="width: 6%;">Estado</th>
              </tr>
              <tr>
                <th style="width: 11%;">Registro de entrada</th>
                <th style="width: 11%;">Inicio del descanso</th>
                <th style="width: 11%;">Fin del descanso</th>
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
      background-color: #525659;
      color: var(--text-main);
      -webkit-font-smoothing: antialiased;
      padding: 20px 0;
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
      box-shadow: 0 4px 12px rgba(0,0,0,0.25);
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
      margin-bottom: 24px;
      page-break-after: always;
      break-after: page;
    }}

    .sheet-wrapper {{
      background: #ffffff;
      width: 816px; /* 8.5in at 96dpi */
      min-height: 1056px; /* 11in at 96dpi */
      padding: 42px 48px;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
    }}

    .sheet-header {{
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      margin-bottom: 12px;
    }}

    .logo-container {{
      display: flex;
      flex-direction: column;
      gap: 2px;
    }}

    .logo-brand-row {{
      display: flex;
      align-items: center;
      gap: 8px;
    }}

    .logo-icon-svg {{
      width: 24px;
      height: 24px;
    }}

    .logo-title {{
      font-size: 22px;
      font-weight: 600;
      color: #2b394a;
      letter-spacing: -0.01em;
    }}

    .logo-subtitle {{
      font-size: 8px;
      font-weight: 600;
      letter-spacing: 0.16em;
      color: #8f9ba5;
      text-transform: uppercase;
      padding-left: 2px;
    }}

    .sheet-header-right {{
      text-align: right;
    }}

    .sheet-main-title {{
      font-size: 22px;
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
      margin-bottom: 18px;
    }}

    .employee-profile-card {{
      display: grid;
      grid-template-columns: 110px 1fr;
      margin-bottom: 16px;
      border: 1px solid var(--border-gray);
      background: #ffffff;
    }}

    .employee-photo-box {{
      border-right: 1px solid var(--border-gray);
      height: 132px;
      background: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }}

    .employee-photo-box img {{
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }}

    .employee-info-table {{
      width: 100%;
      border-collapse: collapse;
    }}

    .employee-info-table tr {{
      border-bottom: 1px solid var(--border-gray);
      height: 33px;
    }}

    .employee-info-table tr:last-child {{
      border-bottom: none;
    }}

    .employee-info-table th {{
      width: 135px;
      padding: 6px 14px;
      text-align: left;
      font-size: 12.5px;
      font-weight: 700;
      color: #1e293b;
      border-right: 1px solid var(--border-gray);
    }}

    .employee-info-table td {{
      padding: 6px 14px;
      font-size: 12.5px;
      color: #334155;
    }}

    .attendance-table-container {{
      width: 100%;
      margin-bottom: 16px;
    }}

    .attendance-table {{
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
    }}

    .attendance-table thead tr:first-child th {{
      background: var(--navy-header);
      color: #ffffff;
      padding: 6px 4px;
      font-size: 10.5px;
      font-weight: 600;
      border: 1px solid var(--navy-border);
      text-align: center;
    }}

    .attendance-table thead tr:nth-child(2) th {{
      background: var(--navy-header);
      color: #ffffff;
      padding: 5px 4px;
      font-size: 9.5px;
      font-weight: 500;
      border: 1px solid var(--navy-border);
      text-align: center;
    }}

    .attendance-table tbody tr {{
      height: 22.5px;
      border-bottom: 1px solid var(--border-gray);
    }}

    .attendance-table tbody td {{
      border: 1px solid var(--border-gray);
      padding: 2px 4px;
      text-align: center;
      color: #1e293b;
    }}

    .attendance-table tbody td.col-date {{
      text-align: left;
      padding-left: 8px;
      white-space: nowrap;
      font-weight: 500;
    }}

    .attendance-table tbody tr.row-weekend td {{
      color: var(--text-weekend);
    }}

    .attendance-table tbody td.col-status {{
      font-weight: 600;
    }}

    .attendance-table tbody tr.row-weekend td.col-status {{
      font-weight: 500;
      color: var(--text-weekend);
    }}

    .observations-section {{
      border: 1px solid var(--border-gray);
      margin-bottom: 28px;
    }}

    .observations-header {{
      background: var(--navy-header);
      color: #ffffff;
      font-size: 11.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      height: 28px;
    }}

    .observations-accent-bar {{
      width: 6px;
      height: 100%;
      background: var(--accent-orange);
      margin-right: 10px;
    }}

    .observations-body {{
      padding: 8px 14px 12px;
      min-height: 140px;
      background: #ffffff;
    }}

    .ruled-line {{
      height: 17px;
      border-bottom: 1px solid #e2e8f0;
      width: 100%;
    }}

    .signature-container {{
      margin-top: 15px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      margin-bottom: 24px;
    }}

    .signature-line {{
      width: 250px;
      border-top: 1px solid #475569;
      margin-bottom: 6px;
    }}

    .signature-label {{
      font-size: 11.5px;
      color: #334155;
    }}

    .sheet-footer {{
      margin-top: auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10px;
      color: #64748b;
      padding-top: 10px;
    }}

    .footer-brand {{
      display: flex;
      align-items: center;
      gap: 6px;
    }}

    .footer-dot {{
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--accent-orange);
      display: inline-block;
    }}

    @media print {{
      body {{
        background: #ffffff !important;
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
        max-width: 100% !important;
        min-height: 100vh !important;
        padding: 15mm 12mm !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }}
      @page {{
        size: letter;
        margin: 0;
      }}
    }}
  </style>
</head>
<body>

  <div class="top-actions">
    <button class="btn-print" onclick="window.print()">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
      Imprimir / Guardar en PDF
    </button>
  </div>

  {"".join(sheets_html)}

</body>
</html>
"""

output_html_path = 'c:/cabosystems-field-service/Resumen_Asistencia_Cabo_Systems.html'
with open(output_html_path, 'w', encoding='utf-8') as f:
    f.write(full_html)

print(f"Generated {output_html_path} with all 21 formatted sheets.")

# Now compile to real PDF using headless Chrome
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
pdf_output_path = r"c:\cabosystems-field-service\Resumen_Asistencia_Cabo_Systems.pdf"

cmd = [
    chrome_path,
    "--headless=new",
    "--disable-gpu",
    "--no-pdf-header-footer",
    f"--print-to-pdf={pdf_output_path}",
    output_html_path
]

print("Compiling PDF with headless Chrome...")
res = subprocess.run(cmd, capture_output=True, text=True)
print("Chrome exit code:", res.returncode)
if os.path.exists(pdf_output_path):
    print(f"SUCCESS: Generated PDF at {pdf_output_path} ({os.path.getsize(pdf_output_path)} bytes)")
else:
    print("PDF generation failed:", res.stderr)
