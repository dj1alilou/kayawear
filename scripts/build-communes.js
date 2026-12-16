const fs = require('fs');
const path = require('path');

const DZ = path.join('C:', 'Users', 'Sc', 'AppData', 'Local', 'Temp', 'kilo', 'dz-geodata', 'data');
const OUT = path.join('C:', 'Users', 'Sc', 'Downloads', 'kaya-store', 'kaya-store', 'public', 'js', 'communes.js');

const WILAYAS_TEXT = 'Adrar,Chlef,Laghouat,Oum El Bouaghi,Batna,Béjaïa,Biskra,Béchar,Blida,Bouira,Tamanrasset,Tébessa,Tlemcen,Tiaret,Tizi Ouzou,Alger,Djelfa,Jijel,Sétif,Saïda,Skikda,Sidi Bel Abbès,Annaba,Guelma,Constantine,Médéa,Mostaganem,M’Sila,Mascara,Ouargla,Oran,El Bayadh,Illizi,Bordj Bou Arréridj,Boumerdès,El Tarf,Tindouf,Tissemsilt,El Oued,Khenchela,Souk Ahras,Tipaza,Mila,Aïn Defla,Naâma,Aïn Témouchent,Ghardaïa,Relizane,Timimoun,Bordj Badji Mokhtar,Ouled Djellal,Béni Abbès,In Salah,In Guezzam,Touggourt,Djanet,El M’Ghair,El Meniaa'.split(',');

const norm = s => String(s)
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u201f\u2033]/g, "'")
  .toLowerCase().replace(/\s+/g, ' ').trim();

const wilayas = JSON.parse(fs.readFileSync(path.join(DZ, 'wilayas.json'), 'utf8'));
const communes = JSON.parse(fs.readFileSync(path.join(DZ, 'communes.json'), 'utf8'));

// code -> name_fr for the 58 real wilayas (codes 01-58)
const codeToName = new Map();
for (const w of wilayas) {
  if (/^0[1-9]$|^[1-5][0-9]$/.test(w.code)) codeToName.set(w.code, w.name_fr);
}

// my WILAYAS_TEXT name -> wilaya code
const nameToCode = new Map();
for (const w of wilayas) nameToCode.set(norm(w.name_fr), w.code);
const special = { 'timimoun': 'timimoune' }; // Timimoun spelled Timimoune in dz-geodata
const wilayaNameToCode = new Map();
for (const n of WILAYAS_TEXT) {
  let key = norm(n);
  if (special[key]) key = special[key];
  const code = nameToCode.get(key);
  if (!code) throw new Error('No wilaya match for: ' + n);
  wilayaNameToCode.set(n, code);
}

// group communes by wilaya code, using name_fr
const byCode = new Map();
for (const c of communes) {
  if (!byCode.has(c.wilaya_code)) byCode.set(c.wilaya_code, []);
  byCode.get(c.wilaya_code).push(c.name_fr);
}
// sort and dedupe
for (const [code, arr] of byCode) {
  const u = [...new Set(arr)].sort((a, b) => a.localeCompare(b));
  byCode.set(code, u);
}

// build map keyed by my WILAYAS_TEXT names
const COMMUNES_BY_WILAYA = {};
for (const n of WILAYAS_TEXT) {
  const code = wilayaNameToCode.get(n);
  COMMUNES_BY_WILAYA[n] = byCode.get(code) || [];
}

const total = Object.values(COMMUNES_BY_WILAYA).reduce((a, b) => a + b.length, 0);
console.log('wilayas:', Object.keys(COMMUNES_BY_WILAYA).length, 'communes total:', total);

const header = '/* Auto-generated from AbdeldjalilChougui/dz-geodata (wilayas.json + communes.json). Do not edit by hand. */\n';
const body = 'const COMMUNES_BY_WILAYA = ' + JSON.stringify(COMMUNES_BY_WILAYA, null, 2) + ';\n';
const footer = 'if (typeof module !== \'undefined\') module.exports = COMMUNES_BY_WILAYA;\n';
fs.writeFileSync(OUT, header + body + footer, 'utf8');
console.log('wrote', OUT);
