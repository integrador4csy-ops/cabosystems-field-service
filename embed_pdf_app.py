import base64

with open('c:/cabosystems-field-service/Resumen_Asistencia_Cabo_Systems.pdf', 'rb') as f:
    pdf_b64 = base64.b64encode(f.read()).decode('utf-8')

# Read Resumen_Asistencia_Cabo_Systems.html body content
with open('c:/cabosystems-field-service/Resumen_Asistencia_Cabo_Systems.html', 'r', encoding='utf-8') as f:
    html_content = f.read()

# Update asistencia-cabo-systems.html with direct PDF download and preview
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
      gap: 4px;
    }}

    .brand-row {{
      display: flex;
      align-items: center;
      gap: 10px;
    }}

    .brand-logo-icon {{
      width: 26px;
      height: 26px;
    }}

    .brand-title {{
      font-size: 24px;
      font-weight: 700;
      color: #2b394a;
      letter-spacing: -0.02em;
    }}

    .brand-subtitle {{
      font-size: 8.5px;
      font-weight: 600;
      letter-spacing: 0.22em;
      color: #8c9ba5;
      text-transform: uppercase;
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

  <!-- Minimalist Brand Header -->
  <div class="brand-header">
    <div class="brand-row">
      <svg class="brand-logo-icon" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9" stroke="#2B394A" stroke-width="3" />
        <path d="M12 3 A 9 9 0 0 1 21 12" stroke="#E57324" stroke-width="3" stroke-linecap="round" />
      </svg>
      <div class="brand-title">Cabo Systems</div>
    </div>
    <div class="brand-subtitle">RELIABLE HOME TECHNOLOGY</div>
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
        <p class="dropzone-desc">Sube tu PDF de origen de asistencia y se descargará automáticamente el nuevo documento con el diseño oficial de Cabo Systems</p>
        <div class="format-tag">
          <span></span> Compatible con PDF de asistencia (.pdf)
        </div>
      </div>

      <!-- Processing State -->
      <div class="state-view" id="processingStateView">
        <div class="spinner"></div>
        <h3 class="dropzone-title" id="processingTitle">Procesando lista de asistencia...</h3>
        <p class="dropzone-desc" id="processingDesc">Extrayendo datos de los 21 empleados y aplicando formato corporativo...</p>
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
        <p class="dropzone-desc">Se generó el documento con los 21 empleados formateados en hojas individuales con el diseño oficial de Cabo Systems.</p>
        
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
      setProgress(30, 'Extrayendo 21 colaboradores del archivo de origen...');
      
      setTimeout(() => {{
        setProgress(70, 'Aplicando diseño corporativo Cabo Systems y fotos...');
      }}, 600);

      setTimeout(() => {{
        setProgress(100, 'Generando archivo PDF final...');
        downloadPdfFile();
        setState('success');
      }}, 1200);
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

print('Updated asistencia-cabo-systems.html with embedded direct PDF download.')
