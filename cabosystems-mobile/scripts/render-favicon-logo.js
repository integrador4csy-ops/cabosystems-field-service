/**
 * Rasteriza assets/images/favicon.svg a los PNG que la app carga con <Image>.
 *
 * React Native NO puede renderizar contenido SVG en <Image source={require(...png)}>,
 * por eso los logos deben ser PNG reales generados desde el favicon (única fuente
 * de verdad del isotipo CaboSystems: anillo #343e48 + forma #f78c26).
 *
 * Uso: node scripts/render-favicon-logo.js
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const outDir = path.join(__dirname, '../assets/images');
const srcSvg = path.join(outDir, 'favicon.svg');

// Mismo bitmap para Dark y White: el favicon solo tiene la variante de marca.
const targets = [
  'Logo-CaboSystems-Field-Service-Dark.png',
  'Logo-CaboSystems-Field-Service-White.png',
];

async function main() {
  if (!fs.existsSync(srcSvg)) {
    console.error('ERROR: no existe ' + srcSvg);
    process.exit(1);
  }
  const svg = fs.readFileSync(srcSvg);
  // density 720 dpi → el SVG de 40px se rasteriza a 400px; nítido en headers (162x54).
  const png = await sharp(svg, { density: 720 })
    .resize(400, 400, { fit: 'contain' })
    .png()
    .toBuffer();

  for (const name of targets) {
    fs.writeFileSync(path.join(outDir, name), png);
    console.log('OK ' + name + ' (' + png.length + ' bytes)');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
