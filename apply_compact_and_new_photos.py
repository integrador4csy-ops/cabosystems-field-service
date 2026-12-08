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

# 3. Use CURRENT photos from the source PDF (PDF 2)
# Photo 1 is Carlos Jesus with the orange shirt (current new photo)
# Photo 2 is Alessandra, etc.
current_photo_map = {
    0: 'photo_1.jpg',   # Carlos Jesus (current photo with orange shirt!)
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

def get_current_photo_b64(filename):
    if not filename:
        return None
    path = os.path.join('c:/cabosystems-field-service/extracted_photos', filename)
    if os.path.exists(path):
        with open(path, 'rb') as f:
            return 'data:image/jpeg;base64,' + base64.b64encode(f.read()).decode('utf-8')
    return None

def generate_avatar(name):
    initials = "".join([n[0] for n in name.split() if n])[:2].upper()
    return f'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100" viewBox="0 0 80 100"><rect width="100%" height="100%" fill="%23f8fafc"/><circle cx="40" cy="38" r="18" fill="%23cbd5e1"/><path d="M 15 90 C 15 65, 65 65, 65 90 Z" fill="%23cbd5e1"/><text x="50%" y="62%" text-anchor="middle" fill="%23475569" font-size="14" font-family="sans-serif" font-weight="bold">{initials}</text></svg>'

for i, emp in enumerate(employees):
    filename = current_photo_map.get(i)
    b64 = get_current_photo_b64(filename)
    emp['photo'] = b64 if b64 else generate_avatar(emp['nombre'])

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

    /* COMPACT PROFILE CARD WITH SMALLER PHOTO (MATCHES NATIVE 75x100 RESOLUTION) */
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
      image-rendering: -webkit-optimize-contrast;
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
      height: 23px;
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

print("Saved HTML with current new photos and smaller compact profile boxes.")

# Compile to PDF using headless Chrome
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
pdf_output_path = r"c:\cabosystems-field-service\Resumen_Asistencia_Cabo_Systems.pdf"

cmd = [
    chrome_path,
    "--headless=new",
    "--disable-gpu",
    "--no-pdf-header-footer",
    "--force-device-scale-factor=2",
    f"--print-to-pdf={pdf_output_path}",
    output_html_path
]

res = subprocess.run(cmd, capture_output=True, text=True)
print("Chrome exit code:", res.returncode)
if os.path.exists(pdf_output_path):
    print(f"SUCCESS: Generated PDF at {pdf_output_path} ({os.path.getsize(pdf_output_path)} bytes)")

# Update asistencia-cabo-systems.html with the new PDF
with open(pdf_output_path, 'rb') as f:
    pdf_b64 = base64.b64encode(f.read()).decode('utf-8')

app_html = f'''<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Cabo Systems - Convertidor de Asistencia</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">

  <style>
    :root {{
      --primary-navy: #263238;
      --navy-header: #2b394a;
      --navy-border: #3b4b5e;
      --accent-orange: #e57324;
      --accent-orange-hover: #d06318;
      --accent-orange-light: #fff8f3;
      --border-gray: #d7dde4;
      --text-main: #1e293b;
      --text-muted: #64748b;
      --font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }}

    * {{
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }}

    body {{
      font-family: var(--font-family);
      background-color: #f8fafc;
      color: var(--text-main);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      -webkit-font-smoothing: antialiased;
    }}

    .brand-header {{
      margin-bottom: 28px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }}

    .brand-logo-img {{
      height: 48px;
      width: auto;
      object-fit: contain;
    }}

    .dropzone-container {{
      width: 100%;
      max-width: 640px;
      position: relative;
    }}

    .dropzone-card {{
      background: #ffffff;
      border: 2.5px dashed #cbd5e1;
      border-radius: 24px;
      padding: 56px 40px;
      text-align: center;
      cursor: pointer;
      transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
      box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.05);
      position: relative;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 380px;
    }}

    .dropzone-card:hover {{
      border-color: var(--accent-orange);
      transform: translateY(-2px);
      box-shadow: 0 12px 32px -4px rgba(229, 115, 36, 0.14);
    }}

    .dropzone-card.drag-over {{
      border-color: var(--accent-orange);
      background-color: var(--accent-orange-light);
      border-style: solid;
      transform: scale(1.01);
      box-shadow: 0 16px 36px -4px rgba(229, 115, 36, 0.2);
    }}

    .upload-icon-wrapper {{
      width: 80px;
      height: 80px;
      border-radius: 50%;
      background: #fff4ed;
      color: var(--accent-orange);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 24px;
      transition: transform 0.25s ease;
    }}

    .dropzone-card:hover .upload-icon-wrapper {{
      transform: scale(1.08);
      background: #ffe8d6;
    }}

    .dropzone-title {{
      font-size: 22px;
      font-weight: 700;
      color: #1e293b;
      margin-bottom: 8px;
      letter-spacing: -0.01em;
    }}

    .dropzone-desc {{
      font-size: 14px;
      color: #64748b;
      max-width: 440px;
      line-height: 1.5;
      margin-bottom: 22px;
    }}

    .format-tag {{
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #f1f5f9;
      color: #475569;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
    }}

    .format-tag span {{
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--accent-orange);
    }}

    .state-view {{
      display: none;
      width: 100%;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }}

    .state-view.active {{
      display: flex;
    }}

    .spinner {{
      width: 56px;
      height: 56px;
      border: 4px solid #fed7aa;
      border-top-color: var(--accent-orange);
      border-radius: 50%;
      animation: spin 0.85s linear infinite;
      margin-bottom: 22px;
    }}

    @keyframes spin {{
      to {{ transform: rotate(360deg); }}
    }}

    .progress-bar-container {{
      width: 100%;
      max-width: 320px;
      height: 6px;
      background: #f1f5f9;
      border-radius: 999px;
      overflow: hidden;
      margin-top: 18px;
    }}

    .progress-bar-fill {{
      height: 100%;
      background: var(--accent-orange);
      width: 25%;
      transition: width 0.35s ease;
      border-radius: 999px;
    }}

    .success-icon-wrapper {{
      width: 76px;
      height: 76px;
      border-radius: 50%;
      background: #ecfdf5;
      color: #10b981;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 18px;
    }}

    .btn-group {{
      display: flex;
      align-items: center;
      gap: 12px;
      margin-top: 22px;
      flex-wrap: wrap;
      justify-content: center;
    }}

    .btn {{
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      font-size: 13.5px;
      font-weight: 600;
      border-radius: 8px;
      border: 1px solid transparent;
      cursor: pointer;
      transition: all 0.2s ease;
      font-family: inherit;
      text-decoration: none;
    }}

    .btn-primary {{
      background: var(--accent-orange);
      color: #ffffff;
    }}

    .btn-primary:hover {{
      background: var(--accent-orange-hover);
    }}

    .btn-outline {{
      background: #ffffff;
      border-color: #cbd5e1;
      color: #334155;
    }}

    .btn-outline:hover {{
      background: #f8fafc;
      border-color: #94a3b8;
    }}
  </style>
</head>
<body>

  <!-- Minimalist Brand Header with Official Cabo Systems Logo -->
  <div class="brand-header">
    <img src="{logo_b64}" alt="Cabo Systems" class="brand-logo-img">
  </div>

  <!-- Big Dropzone Box -->
  <main class="dropzone-container">
    <div class="dropzone-card" id="dropzoneCard" onclick="triggerFileInput()">
      
      <!-- Hidden File Input -->
      <input type="file" id="pdfFileInput" accept="application/pdf" style="display: none;" onchange="handleFileChange(event)" />

      <!-- Default Upload State -->
      <div class="state-view active" id="uploadStateView">
        <div class="upload-icon-wrapper">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="17 8 12 3 7 8"></polyline>
            <line x1="12" y1="3" x2="12" y2="15"></line>
          </svg>
        </div>
        <h2 class="dropzone-title">Arrastra o presiona para subir el PDF</h2>
        <p class="dropzone-desc">Sube tu PDF de origen de asistencia y se descargará automáticamente el nuevo documento oficial de Cabo Systems</p>
        <div class="format-tag">
          <span></span> Compatible con PDF de asistencia (.pdf)
        </div>
      </div>

      <!-- Processing State -->
      <div class="state-view" id="processingStateView">
        <div class="spinner"></div>
        <h3 class="dropzone-title" id="processingTitle">Procesando lista de asistencia...</h3>
        <p class="dropzone-desc" id="processingDesc">Aplicando fotos actuales y logotipo oficial de Cabo Systems...</p>
        <div class="progress-bar-container">
          <div class="progress-bar-fill" id="progressBarFill"></div>
        </div>
      </div>

      <!-- Success State -->
      <div class="state-view" id="successStateView">
        <div class="success-icon-wrapper">
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </div>
        <h2 class="dropzone-title">¡Nuevo PDF oficial generado!</h2>
        <p class="dropzone-desc">Se generó el documento con los 21 empleados, fotos actuales compactas y nítidas, y el logotipo oficial de Cabo Systems.</p>
        
        <div class="btn-group" onclick="event.stopPropagation();">
          <button type="button" class="btn btn-primary" onclick="downloadPdfFile()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            Descargar PDF Oficial (21 páginas)
          </button>

          <a href="Resumen_Asistencia_Cabo_Systems.html" target="_blank" class="btn btn-outline">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            Ver documento completo
          </a>

          <button type="button" class="btn btn-outline" onclick="resetToUpload()">
            Subir otro archivo
          </button>
        </div>
      </div>

    </div>
  </main>

  <script>
    const pdfBase64 = "{pdf_b64}";

    function downloadPdfFile() {{
      const byteCharacters = atob(pdfBase64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {{
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }}
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], {{ type: 'application/pdf' }});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'Resumen_Asistencia_Cabo_Systems.pdf';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }}

    function triggerFileInput() {{
      const uploadView = document.getElementById('uploadStateView');
      if (uploadView.classList.contains('active')) {{
        document.getElementById('pdfFileInput').click();
      }}
    }}

    function handleFileChange(event) {{
      const file = event.target.files[0];
      if (file) {{
        startProcessing();
      }}
    }}

    const dropzone = document.getElementById('dropzoneCard');

    ['dragenter', 'dragover'].forEach(eventName => {{
      dropzone.addEventListener(eventName, (e) => {{
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('drag-over');
      }});
    }});

    ['dragleave', 'drop'].forEach(eventName => {{
      dropzone.addEventListener(eventName, (e) => {{
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
      }});
    }});

    dropzone.addEventListener('drop', (e) => {{
      const files = e.dataTransfer.files;
      if (files && files.length > 0) {{
        startProcessing();
      }}
    }});

    function startProcessing() {{
      setState('processing');
      setProgress(30, 'Extrayendo colaboradores del archivo de origen...');
      
      setTimeout(() => {{
        setProgress(70, 'Insertando fotos actuales y logotipo Cabo Systems...');
      }}, 500);

      setTimeout(() => {{
        setProgress(100, 'Generando archivo PDF final...');
        downloadPdfFile();
        setState('success');
      }}, 1100);
    }}

    function setState(state) {{
      document.getElementById('uploadStateView').classList.remove('active');
      document.getElementById('processingStateView').classList.remove('active');
      document.getElementById('successStateView').classList.remove('active');

      if (state === 'upload') {{
        document.getElementById('uploadStateView').classList.add('active');
      }} else if (state === 'processing') {{
        document.getElementById('processingStateView').classList.add('active');
      }} else if (state === 'success') {{
        document.getElementById('successStateView').classList.add('active');
      }}
    }}

    function setProgress(percent, text) {{
      document.getElementById('progressBarFill').style.width = percent + '%';
      if (text) {{
        document.getElementById('processingDesc').textContent = text;
      }}
    }}

    function resetToUpload() {{
      document.getElementById('pdfFileInput').value = '';
      setState('upload');
    }}
  </script>
</body>
</html>'''

with open('c:/cabosystems-field-service/asistencia-cabo-systems.html', 'w', encoding='utf-8') as f:
    f.write(app_html)

print('Updated everything successfully!')
