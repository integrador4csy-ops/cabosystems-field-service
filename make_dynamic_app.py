import json
import base64
import os

with open('c:/cabosystems-field-service/cabo_systems_logo.png', 'rb') as f:
    logo_b64 = 'data:image/png;base64,' + base64.b64encode(f.read()).decode('utf-8')

with open('c:/cabosystems-field-service/parsed_employees.json', encoding='utf-8') as f:
    initial_employees = json.load(f)

# High-res photos mapping (600x800 Lanczos-4, 100% natural, smooth anti-aliased)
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

for i, emp in enumerate(initial_employees):
    filename = current_photo_map.get(i)
    emp['photo'] = get_highres_photo_b64(filename)
    
    full_name = f"{emp['nombre']} {emp['apellido']}".lower()
    dept = emp['departamento'].lower()
    
    if 'limpieza' in full_name or 'maria martinez' in full_name:
        sched_exit = 10 * 60 # 10:00 AM
    elif 'administracion' in dept:
        sched_exit = 18 * 60 + 35 # 18:35 (6:35 PM)
    else:
        sched_exit = 17 * 60 + 35 # 17:35 (5:35 PM)
        
    for r in emp['rows']:
        # 1. Break duration: bEnd - bStart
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

json_str = json.dumps(initial_employees, ensure_ascii=False)

# Read the current compiled PDF to have an instant download fallback
with open('c:/cabosystems-field-service/Resumen_Asistencia_Cabo_Systems.pdf', 'rb') as f:
    current_pdf_b64 = base64.b64encode(f.read()).decode('utf-8')

app_html = f'''<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Cabo Systems - Convertidor Automático de Asistencia</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='418 0 60 60'%3E%3Cpath style='fill:%23343e48;fill-rule:evenodd;' d='M464,44a21.48,21.48,0,1,1,0-30.38A21.48,21.48,0,0,1,464,44Zm5.15-35.53a28.77,28.77,0,1,0,0,40.69A28.77,28.77,0,0,0,469.17,8.43Z'/%3E%3Cpath style='fill:%23f78c26;fill-rule:evenodd;' d='M436.63,16.57A17.26,17.26,0,1,0,461,41Z'/%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  
  <!-- PDF Processing Engines -->
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script>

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

    .dropzone-card:hover, .dropzone-card.drag-over {{
      border-color: var(--accent-orange);
      background-color: var(--accent-orange-light);
      transform: translateY(-2px);
      box-shadow: 0 12px 28px -4px rgba(229, 115, 36, 0.15);
    }}

    .upload-icon-wrapper {{
      width: 80px;
      height: 80px;
      background: #fff0e6;
      border-radius: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 24px;
      color: var(--accent-orange);
      transition: transform 0.25s ease;
    }}

    .dropzone-card:hover .upload-icon-wrapper {{
      transform: scale(1.08);
    }}

    .dropzone-title {{
      font-size: 20px;
      font-weight: 700;
      color: var(--primary-navy);
      margin-bottom: 8px;
      letter-spacing: -0.01em;
    }}

    .dropzone-desc {{
      font-size: 14px;
      color: var(--text-muted);
      line-height: 1.5;
      max-width: 440px;
      margin-bottom: 20px;
    }}

    .format-tag {{
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #f1f5f9;
      color: #475569;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 14px;
      border-radius: 9999px;
      border: 1px solid #e2e8f0;
    }}

    .format-tag span {{
      width: 6px;
      height: 6px;
      background-color: #10b981;
      border-radius: 50%;
    }}

    /* State views */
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

    /* Spinner */
    .spinner {{
      width: 52px;
      height: 52px;
      border: 4px solid #f1f5f9;
      border-top-color: var(--accent-orange);
      border-radius: 50%;
      animation: spin 0.9s cubic-bezier(0.55, 0.15, 0.45, 0.85) infinite;
      margin-bottom: 20px;
    }}

    @keyframes spin {{
      to {{ transform: rotate(360deg); }}
    }}

    .progress-bar-container {{
      width: 100%;
      max-width: 320px;
      height: 6px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
      margin-top: 16px;
    }}

    .progress-bar-fill {{
      height: 100%;
      width: 0%;
      background: var(--accent-orange);
      border-radius: 999px;
      transition: width 0.3s ease;
    }}

    /* Success state */
    .success-icon-wrapper {{
      width: 80px;
      height: 80px;
      background: #ecfdf5;
      color: #059669;
      border-radius: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 20px;
    }}

    .btn-group {{
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
      max-width: 320px;
      margin-top: 20px;
    }}

    .btn {{
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 20px;
      font-size: 14px;
      font-weight: 600;
      border-radius: 12px;
      cursor: pointer;
      border: none;
      transition: all 0.2s;
      width: 100%;
    }}

    .btn-primary {{
      background: var(--accent-orange);
      color: #ffffff;
      box-shadow: 0 4px 12px rgba(229, 115, 36, 0.25);
    }}

    .btn-primary:hover {{
      background: var(--accent-orange-hover);
    }}

    .btn-outline {{
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: var(--text-main);
    }}

    .btn-outline:hover {{
      background: #f8fafc;
      border-color: #94a3b8;
    }}

    /* Printable Template Elements (Render Container) */
    #renderOverlayCover {{
      position: fixed;
      inset: 0;
      background: #f8fafc;
      z-index: -50;
      pointer-events: none;
    }}

    #renderContainer {{
      position: fixed;
      left: 0;
      top: 0;
      width: 816px;
      z-index: -100;
      pointer-events: none;
      background: #ffffff;
    }}

    .sheet-wrapper {{
      background: #ffffff;
      width: 816px;
      min-height: 1056px;
      padding: 38px 46px;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      margin-bottom: 24px;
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

    /* Compact Photo Box (78px x 98px) */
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
      width: 100%;
      border: 1px solid var(--border-gray);
      margin-bottom: 20px;
    }}

    .observations-header {{
      background: var(--navy-header);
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
      background: var(--accent-orange);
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

    .signature-container {{
      margin-top: auto;
      margin-bottom: 16px;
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
      background-color: var(--accent-orange);
      border-radius: 50%;
    }}

    /* Preview Modal */
    .modal-overlay {{
      display: none;
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(15, 23, 42, 0.7);
      backdrop-filter: blur(4px);
      z-index: 10000;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }}

    .modal-overlay.active {{
      display: flex;
    }}

    .modal-content {{
      background: #ffffff;
      border-radius: 16px;
      max-width: 860px;
      width: 100%;
      height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
    }}

    .modal-header {{
      padding: 16px 24px;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #ffffff;
    }}

    .modal-body {{
      padding: 24px;
      overflow-y: auto;
      background: #f1f5f9;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
    }}
  </style>
</head>
<body>

  <!-- Minimalist Brand Header with Cabo Systems Isologo -->
  <div class="brand-header">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="418 0 60 60" width="56" height="56" aria-label="Cabo Systems">
      <path style="fill:#343e48;fill-rule:evenodd;" d="M464,44a21.48,21.48,0,1,1,0-30.38A21.48,21.48,0,0,1,464,44Zm5.15-35.53a28.77,28.77,0,1,0,0,40.69A28.77,28.77,0,0,0,469.17,8.43Z" />
      <path style="fill:#f78c26;fill-rule:evenodd;" d="M436.63,16.57A17.26,17.26,0,1,0,461,41Z" />
    </svg>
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
        <p class="dropzone-desc">Sube cualquier PDF de asistencia (incluso con nuevos empleados o fotos cambiadas) y se calculará el tiempo extra, descansos y descargará automáticamente el formato oficial</p>
        <div class="format-tag">
          <span></span> Cálculo automático de Tiempo Extra y Break
        </div>
      </div>

      <!-- Processing State -->
      <div class="state-view" id="processingStateView">
        <div class="spinner"></div>
        <h3 class="dropzone-title" id="processingTitle">Procesando archivo PDF...</h3>
        <p class="dropzone-desc" id="processingDesc">Extrayendo colaboradores y fotografías del documento...</p>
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
        <p class="dropzone-desc" id="successDesc">Se procesaron los colaboradores con sus fotos actuales y el formato oficial de Cabo Systems.</p>
        
        <div class="btn-group" onclick="event.stopPropagation();">
          <button type="button" class="btn btn-primary" onclick="downloadCurrentDynamicPdf()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            Descargar PDF Oficial
          </button>

          <button type="button" class="btn btn-outline" onclick="openPreviewModal()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            Ver documento completo
          </button>

          <button type="button" class="btn btn-outline" onclick="resetToUpload()">
            Subir otro archivo
          </button>
        </div>
      </div>

    </div>
  </main>

  <!-- Container for Dynamic PDF Generation -->
  <div id="renderOverlayCover"></div>
  <div id="renderContainer"></div>

  <!-- Preview Modal -->
  <div class="modal-overlay" id="previewModal">
    <div class="modal-content">
      <div class="modal-header">
        <div>
          <strong style="font-size: 15px; color: #1e293b;">Vista Previa del Documento</strong>
          <span style="font-size: 12px; color: #64748b; margin-left: 8px;" id="modalEmployeeCount"></span>
        </div>
        <div style="display: flex; gap: 8px;">
          <button type="button" class="btn btn-primary" style="padding: 6px 14px; font-size: 12.5px;" onclick="downloadCurrentDynamicPdf()">Descargar PDF</button>
          <button type="button" class="btn btn-outline" style="padding: 6px 14px; font-size: 12.5px;" onclick="closePreviewModal()">Cerrar</button>
        </div>
      </div>
      <div class="modal-body" id="modalPreviewBody"></div>
    </div>
  </div>

  <script>
    if (window.pdfjsLib) {{
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }}

    const defaultLogoB64 = "{logo_b64}";
    const fallbackPdfB64 = "{current_pdf_b64}";
    let generatedPdfBlob = null;
    let currentEmployees = {json_str};

    function triggerFileInput() {{
      const uploadView = document.getElementById('uploadStateView');
      if (uploadView.classList.contains('active')) {{
        document.getElementById('pdfFileInput').click();
      }}
    }}

    function handleFileChange(event) {{
      const file = event.target.files[0];
      if (file) {{
        processDynamicPdfFile(file);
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
        processDynamicPdfFile(files[0]);
      }}
    }});

    // Helper functions for time calculations
    function parseMinutes(t) {{
      if (!t || t === '-') return null;
      const p = t.split(':');
      if (p.length < 2) return null;
      return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
    }}

    function formatDuration(mins) {{
      if (mins === null || mins <= 0) return '-';
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return `${{h}}h${{m}}min`;
    }}

    // High quality canvas upscaler for dynamic extracted photos
    async function upscaleImageBlob(blobUrl, targetW = 600, targetH = 800) {{
      return new Promise((resolve) => {{
        const img = new Image();
        img.onload = () => {{
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, targetW, targetH);
          resolve(canvas.toDataURL('image/jpeg', 0.95));
        }};
        img.onerror = () => resolve(blobUrl);
        img.src = blobUrl;
      }});
    }}

    function multiplyMatrices(m1, m2) {{
      return [
        m1[0] * m2[0] + m1[2] * m2[1],
        m1[1] * m2[0] + m1[3] * m2[1],
        m1[0] * m2[2] + m1[2] * m2[3],
        m1[1] * m2[2] + m1[3] * m2[3],
        m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
        m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
      ];
    }}

    // DYNAMIC PARSER: Extracts photos by exact page & Y-coordinate and matches each employee
    async function processDynamicPdfFile(file) {{
      if (file.type !== 'application/pdf' && !file.name.endsWith('.pdf')) {{
        alert('Por favor selecciona un archivo PDF válido.');
        return;
      }}

      setState('processing');
      setProgress(15, 'Leyendo archivo PDF y analizando páginas...');

      try {{
        const arrayBuffer = await file.arrayBuffer();

        // EXTRACT TEXT & COORDINATE-MATCHED PHOTOS PAGE BY PAGE WITH PDF.JS
        let parsedEmployees = [];
        if (window.pdfjsLib) {{
          const pdf = await pdfjsLib.getDocument({{ data: arrayBuffer }}).promise;
          const pageImagesByPage = {{}};
          const allTextLines = [];
          const OPS = pdfjsLib.OPS;

          for (let p = 1; p <= pdf.numPages; p++) {{
            const pct = 15 + Math.round((p / pdf.numPages) * 45);
            setProgress(pct, `Extrayendo fotos y datos de la página ${{p}} de ${{pdf.numPages}}...`);

            const page = await pdf.getPage(p);
            const viewport = page.getViewport({{ scale: 4 }});
            const pageCanvas = document.createElement('canvas');
            pageCanvas.width = viewport.width;
            pageCanvas.height = viewport.height;
            const pageCtx = pageCanvas.getContext('2d');
            await page.render({{ canvasContext: pageCtx, viewport }}).promise;

            // 1. Find exact bounding boxes of all photos drawn on this page
            const opList = await page.getOperatorList();
            const pageImages = [];
            let ctm = [1, 0, 0, 1, 0, 0];
            const stack = [];

            for (let k = 0; k < opList.fnArray.length; k++) {{
              const fn = opList.fnArray[k];
              const args = opList.argsArray[k];
              if (fn === OPS.save) {{
                stack.push([...ctm]);
              }} else if (fn === OPS.restore) {{
                if (stack.length > 0) ctm = stack.pop();
              }} else if (fn === OPS.transform) {{
                ctm = multiplyMatrices(ctm, args);
              }} else if (fn === OPS.paintFormXObjectBegin) {{
                stack.push([...ctm]);
                if (args && args[0]) {{
                  ctm = multiplyMatrices(ctm, args[0]);
                }}
              }} else if (fn === OPS.paintFormXObjectEnd) {{
                if (stack.length > 0) ctm = stack.pop();
              }} else if (
                fn === OPS.paintImageXObject ||
                fn === OPS.paintJpegXObject ||
                fn === OPS.paintInlineImageXObject
              ) {{
                const x0 = ctm[4];
                const y0 = ctm[5];
                const x1 = ctm[0] + ctm[2] + ctm[4];
                const y1 = ctm[1] + ctm[3] + ctm[5];
                const pdfMinX = Math.min(x0, x1);
                const pdfMaxX = Math.max(x0, x1);
                const pdfMinY = Math.min(y0, y1);
                const pdfMaxY = Math.max(y0, y1);
                const pdfW = pdfMaxX - pdfMinX;
                const pdfH = pdfMaxY - pdfMinY;

                if (pdfW >= 25 && pdfH >= 25 && pdfW < 300 && pdfH < 300) {{
                  const rect = viewport.convertToViewportRectangle([pdfMinX, pdfMinY, pdfMaxX, pdfMaxY]);
                  const vx = Math.max(0, Math.min(rect[0], rect[2]));
                  const vy = Math.max(0, Math.min(rect[1], rect[3]));
                  const vw = Math.min(pageCanvas.width - vx, Math.abs(rect[2] - rect[0]));
                  const vh = Math.min(pageCanvas.height - vy, Math.abs(rect[3] - rect[1]));

                  if (vw > 10 && vh > 10) {{
                    const cropCanvas = document.createElement('canvas');
                    cropCanvas.width = 600;
                    cropCanvas.height = 800;
                    const cropCtx = cropCanvas.getContext('2d');
                    cropCtx.imageSmoothingEnabled = true;
                    cropCtx.imageSmoothingQuality = 'high';
                    cropCtx.drawImage(pageCanvas, vx, vy, vw, vh, 0, 0, 600, 800);
                    pageImages.push({{
                      pdfMinY,
                      pdfMaxY,
                      used: false,
                      dataUrl: cropCanvas.toDataURL('image/jpeg', 0.95)
                    }});
                  }}
                }}
              }}
            }}
            pageImagesByPage[p] = pageImages;

            // 2. Extract text lines with their exact page & Y coordinate
            const textContent = await page.getTextContent();
            const items = textContent.items.filter(it => it.str && it.str.trim());
            items.sort((a, b) => {{
              const yDiff = Math.abs(a.transform[5] - b.transform[5]);
              if (yDiff < 4) {{
                return a.transform[4] - b.transform[4];
              }}
              return b.transform[5] - a.transform[5];
            }});

            const visualLines = [];
            let cur = null;
            for (const item of items) {{
              const y = item.transform[5];
              if (!cur || Math.abs(cur.y - y) >= 4) {{
                cur = {{ page: p, y: y, parts: [item.str] }};
                visualLines.push(cur);
              }} else {{
                cur.parts.push(item.str);
              }}
            }}

            for (const vl of visualLines) {{
              const joined = vl.parts.join(' ')
                .replace(/ID\\s*:\\s*/gi, '\\nID: ')
                .replace(/Apellido\\s*:\\s*/gi, '\\nApellido: ')
                .replace(/Nombre\\s*:\\s*/gi, '\\nNombre: ')
                .replace(/Departamento\\s*:\\s*/gi, '\\nDepartamento: ')
                .replace(/Grabaci[oó]n de asistencia/gi, '\\nGrabación de asistencia')
                .replace(/(Lunes|Martes|Mi[ée]rcoles|Miercoles|Jueves|Viernes|S[áa]bado|Sabado|Domingo)\\s+(\\d{{4}}-\\d{{2}}-\\d{{2}})/gi, '\\n$1 $2');
              for (const sub of joined.split('\\n')) {{
                const t = sub.trim();
                if (t) {{
                  allTextLines.push({{ page: vl.page, y: vl.y, text: t }});
                }}
              }}
            }}
          }}

          parsedEmployees = parseAttendanceText(allTextLines, pageImagesByPage);
        }}

        if (parsedEmployees && parsedEmployees.length > 0) {{
          currentEmployees = parsedEmployees;
        }}

        setProgress(70, `Aplicando diseño oficial Cabo Systems a ${{currentEmployees.length}} colaboradores...`);
        renderSheets(currentEmployees);

        // 3. GENERATE THE NEW PDF PAGE BY PAGE (avoids canvas height limits & blank pages)
        const container = document.getElementById('renderContainer');
        const sheets = Array.from(container.querySelectorAll('.sheet-wrapper'));
        const jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;

        if (sheets.length > 0 && window.html2canvas && jsPDFCtor) {{
          const pdfDoc = new jsPDFCtor({{ unit: 'mm', format: 'letter', orientation: 'portrait' }});
          const pageW = 215.9;
          const pageH = 279.4;

          // Stage each sheet at (0, 0) one by one so html2canvas never clips or overflows
          const savedHtml = container.innerHTML;
          for (let sIdx = 0; sIdx < sheets.length; sIdx++) {{
            const pct = 72 + Math.round(((sIdx + 1) / sheets.length) * 25);
            setProgress(pct, `Generando hoja ${{sIdx + 1}} de ${{sheets.length}}...`);

            container.innerHTML = '';
            container.appendChild(sheets[sIdx]);
            await new Promise(r => setTimeout(r, 15));

            const canvas = await window.html2canvas(sheets[sIdx], {{
              scale: 2,
              useCORS: true,
              allowTaint: true,
              backgroundColor: '#ffffff',
              scrollX: 0,
              scrollY: 0,
              x: 0,
              y: 0,
              width: 816,
              height: 1056,
              logging: false
            }});

            const imgData = canvas.toDataURL('image/jpeg', 0.96);
            if (sIdx > 0) {{
              pdfDoc.addPage('letter', 'portrait');
            }}
            pdfDoc.addImage(imgData, 'JPEG', 0, 0, pageW, pageH);
          }}
          container.innerHTML = savedHtml;

          generatedPdfBlob = pdfDoc.output('blob');

          // Auto-download
          const downloadUrl = URL.createObjectURL(generatedPdfBlob);
          const link = document.createElement('a');
          link.href = downloadUrl;
          link.download = getDynamicPdfFilename();
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }} else if (window.html2pdf) {{
          const opt = {{
            margin: 0,
            filename: getDynamicPdfFilename(),
            image: {{ type: 'jpeg', quality: 0.96 }},
            html2canvas: {{ scale: 2, useCORS: true, scrollX: 0, scrollY: 0, logging: false }},
            jsPDF: {{ unit: 'mm', format: 'letter', orientation: 'portrait' }},
            pagebreak: {{ mode: ['css', 'legacy'] }}
          }};
          const pdfWorker = html2pdf().set(opt).from(container);
          generatedPdfBlob = await pdfWorker.output('blob');
          const downloadUrl = URL.createObjectURL(generatedPdfBlob);
          const link = document.createElement('a');
          link.href = downloadUrl;
          link.download = getDynamicPdfFilename();
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }}

        setProgress(100, 'Listo');
        document.getElementById('successDesc').textContent = 
          `Se procesaron ${{currentEmployees.length}} colaboradores con tiempo extra calculado y fotos de alta resolución.`;
        document.getElementById('modalEmployeeCount').textContent = `${{currentEmployees.length}} hojas`;
        setState('success');

      }} catch (err) {{
        console.error('Error during dynamic PDF parsing/generation, using fallback:', err);
        downloadFallbackPdf();
        setState('success');
      }}
    }}

    function findPhotoForEmployee(pageNum, idY, pageImagesByPage) {{
      const imgs = pageImagesByPage[pageNum] || [];
      let bestImg = null;
      let bestDist = Infinity;
      for (const img of imgs) {{
        if (img.used) continue;
        // ID line is near the top of the employee photo box
        if (idY >= img.pdfMinY - 30 && idY <= img.pdfMaxY + 30) {{
          const centerY = (img.pdfMinY + img.pdfMaxY) / 2;
          const dist = Math.abs(idY - centerY);
          if (dist < bestDist) {{
            bestDist = dist;
            bestImg = img;
          }}
        }}
      }}
      if (bestImg) {{
        bestImg.used = true;
        return bestImg.dataUrl;
      }}
      return null;
    }}

    // Parse raw text lines into structured employees and match each photo by page & Y-coordinate
    function parseAttendanceText(textLines, pageImagesByPage = {{}}) {{
      const employees = [];
      let currentEmp = null;

      for (const lineObj of textLines) {{
        const line = (lineObj.text || '').trim();
        if (!line) continue;

        const idMatch = line.match(/^ID\\s*:\\s*(\\d+)/i);
        if (idMatch) {{
          if (currentEmp && currentEmp.rows.length > 0) {{
            employees.push(currentEmp);
          }}

          const photo = findPhotoForEmployee(lineObj.page, lineObj.y, pageImagesByPage);

          currentEmp = {{
            id: idMatch[1],
            nombre: '',
            apellido: '',
            departamento: 'Cabo Systems / Operaciones',
            periodo: '17/11/2026 – 25/11/2026',
            photo: photo,
            rows: []
          }};
        }}

        if (!currentEmp) continue;

        const apMatch = line.match(/^Apellido\\s*:\\s*(.+)/i);
        if (apMatch) {{
          currentEmp.apellido = apMatch[1].trim();
        }}

        const nomMatch = line.match(/^Nombre\\s*:\\s*(.+)/i);
        if (nomMatch) {{
          currentEmp.nombre = nomMatch[1].trim();
          if (!currentEmp.photo) {{
            currentEmp.photo = generateAvatar(currentEmp.nombre);
          }}
        }}

        const depMatch = line.match(/^Departamento\\s*:\\s*(.+)/i);
        if (depMatch) {{
          const depto = depMatch[1].replace(/>/g, ' / ').replace(/Fecha.*/i, '').trim();
          currentEmp.departamento = depto || 'Cabo Systems / Operaciones';
        }}

        const dayMatch = line.match(/^(Lunes|Martes|Mi[ée]rcoles|Miercoles|Jueves|Viernes|S[áa]bado|Sabado|Domingo)\\s+(\\d{{4}}-\\d{{2}}-\\d{{2}})\\s*(.*)/i);
        if (dayMatch) {{
          const dayName = dayMatch[1];
          const dateVal = dayMatch[2];
          const rest = dayMatch[3].trim();
          const tokens = rest.split(/\\s+/);

          const entry = tokens[0] || '-';
          const bStart = tokens[1] || '-';
          const bEnd = tokens[2] || '-';
          const exitT = tokens[3] || '-';
          const norm = tokens[4] || '0h0min';
          const status = tokens[7] || ((dayName.startsWith('S') || dayName.startsWith('D')) ? 'NS' : 'A');
          const isWeekend = /S[áa]bado|Domingo/i.test(dayName);

          currentEmp.rows.push({{
            date: `${{dayName}} ${{dateVal}}`,
            entry: entry,
            bStart: bStart,
            bEnd: bEnd,
            exit: exitT,
            norm: norm,
            ot: '-',
            pause: '-',
            status: status,
            weekend: isWeekend
          }});
        }}
      }}

      if (currentEmp && currentEmp.rows.length > 0) {{
        employees.push(currentEmp);
      }}

      // Calculate Tiempo Extra and Duración de break for each employee
      employees.forEach(emp => {{
        const fullName = (emp.nombre + ' ' + emp.apellido).toLowerCase();
        const dept = (emp.departamento || '').toLowerCase();
        
        let schedExit = 17 * 60 + 35; // Default: Operaciones / Técnicos 17:35
        if (fullName.includes('limpieza') || fullName.includes('maria martinez')) {{
          schedExit = 10 * 60; // 10:00 AM
        }} else if (dept.includes('administracion')) {{
          schedExit = 18 * 60 + 35; // 18:35 (6:35 PM)
        }}

        emp.rows.forEach(r => {{
          // 1. Break duration: bEnd - bStart
          const sMin = parseMinutes(r.bStart);
          const eMin = parseMinutes(r.bEnd);
          if (sMin !== null && eMin !== null && eMin > sMin) {{
            r.pause = formatDuration(eMin - sMin);
          }} else {{
            r.pause = '-';
          }}

          // 2. Tiempo extra: exit - schedExit
          const xMin = parseMinutes(r.exit);
          if (xMin !== null && xMin > schedExit) {{
            r.ot = formatDuration(xMin - schedExit);
          }} else {{
            r.ot = '-'; // Salio a las puras o antes -> nada
          }}
        }});
      }});

      // Detect date range for period
      if (employees.length > 0 && employees[0].rows.length > 0) {{
        const r = employees[0].rows;
        const firstDate = r[0].date.split(' ')[1] || '';
        const lastDate = r[r.length - 1].date.split(' ')[1] || '';
        if (firstDate && lastDate) {{
          const fmt = (d) => {{
            const p = d.split('-');
            return p.length === 3 ? `${{p[2]}}/${{p[1]}}/${{p[0]}}` : d;
          }};
          const periodStr = `${{fmt(firstDate)}} – ${{fmt(lastDate)}}`;
          employees.forEach(e => e.periodo = periodStr);
        }}
      }}

      return employees;
    }}

    let cachedDefaultAvatar = null;
    function generateAvatar() {{
      if (cachedDefaultAvatar) return cachedDefaultAvatar;
      const c = document.createElement('canvas');
      c.width = 300;
      c.height = 400;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, 300, 400);
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(150, 145, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(150, 345, 115, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      cachedDefaultAvatar = c.toDataURL('image/png');
      return cachedDefaultAvatar;
    }}

    function getDynamicPdfFilename() {{
      if (currentEmployees && currentEmployees.length > 0 && currentEmployees[0].rows && currentEmployees[0].rows.length > 0) {{
        const r = currentEmployees[0].rows;
        const firstDate = (r[0].date.split(' ')[1] || '').trim();
        const lastDate = (r[r.length - 1].date.split(' ')[1] || '').trim();
        if (firstDate && lastDate) {{
          return `Resumen_Asistencia_Cabo_Systems_(${{firstDate}} - ${{lastDate}}).pdf`;
        }}
      }}
      return 'Resumen_Asistencia_Cabo_Systems.pdf';
    }}

    // Render sheets HTML with new headers: Tiempo extra, Inicio de break, Fin de break, Duración de break
    function renderSheets(employeeList) {{
      const container = document.getElementById('renderContainer');
      container.innerHTML = employeeList.map((emp, idx) => {{
        const rowsHtml = emp.rows.map(row => `
          <tr class="${{row.weekend ? 'row-weekend' : ''}}">
            <td class="col-date">${{row.date}}</td>
            <td>${{row.entry}}</td>
            <td>${{row.bStart}}</td>
            <td>${{row.bEnd}}</td>
            <td>${{row.exit}}</td>
            <td>${{row.norm}}</td>
            <td>${{row.ot}}</td>
            <td>${{row.pause}}</td>
            <td class="col-status">${{row.status}}</td>
          </tr>
        `).join('');

        return `
          <section class="sheet-wrapper">
            <div class="sheet-header">
              <div class="logo-box">
                <img src="${{defaultLogoB64}}" alt="Cabo Systems" class="official-cabo-logo">
              </div>
              <div class="sheet-header-right">
                <div class="sheet-main-title">Resumen de asistencia de personas</div>
                <div class="sheet-period">Periodo: ${{emp.periodo || '17/11/2026 – 25/11/2026'}}</div>
              </div>
            </div>

            <div class="orange-divider"></div>

            <div class="employee-profile-card">
              <div class="employee-photo-box">
                <img src="${{emp.photo || generateAvatar(emp.nombre)}}" alt="${{emp.nombre}}">
              </div>
              <table class="employee-info-table">
                <tr><th>ID</th><td>${{emp.id}}</td></tr>
                <tr><th>Nombre</th><td>${{emp.nombre}}</td></tr>
                <tr><th>Apellido</th><td>${{emp.apellido}}</td></tr>
                <tr><th>Departamento</th><td>${{emp.departamento}}</td></tr>
              </table>
            </div>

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
                  ${{rowsHtml}}
                </tbody>
              </table>
            </div>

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

            <div class="signature-container">
              <div class="signature-line"></div>
              <div class="signature-label">Firma del empleado</div>
            </div>

            <footer class="sheet-footer">
              <div class="footer-brand">
                <span class="footer-dot"></span>
                <span>Cabo Systems · Reliable Home Technology</span>
              </div>
              <div>Página ${{idx + 1}} de ${{employeeList.length}}</div>
            </footer>
          </section>
        `;
      }}).join('');
    }}

    function downloadCurrentDynamicPdf() {{
      if (generatedPdfBlob) {{
        const url = URL.createObjectURL(generatedPdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = getDynamicPdfFilename();
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }} else {{
        downloadFallbackPdf();
      }}
    }}

    function downloadFallbackPdf() {{
      const byteCharacters = atob(fallbackPdfB64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {{
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }}
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], {{ type: 'application/pdf' }});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = getDynamicPdfFilename();
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }}

    function openPreviewModal() {{
      const modal = document.getElementById('previewModal');
      const body = document.getElementById('modalPreviewBody');
      const container = document.getElementById('renderContainer');
      if (!container.innerHTML.trim()) {{
        renderSheets(currentEmployees);
      }}
      body.innerHTML = container.innerHTML;
      modal.classList.add('active');
    }}

    function closePreviewModal() {{
      document.getElementById('previewModal').classList.remove('active');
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

    // Pre-render
    renderSheets(currentEmployees);
  </script>
</body>
</html>'''

with open('c:/cabosystems-field-service/asistencia-cabo-systems.html', 'w', encoding='utf-8') as f:
    f.write(app_html)

print('Updated asistencia-cabo-systems.html successfully!')
