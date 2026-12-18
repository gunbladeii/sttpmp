import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '../public');

mkdirSync(publicDir, { recursive: true });

const buildTime = new Date().toISOString();
const version = {
  version: '1.0.0',
  buildTime,
  description: 'STRiKe - Status Tindakan Terhadap Perakuan Menteri Pendidikan'
};

writeFileSync(join(publicDir, 'version.json'), JSON.stringify(version, null, 2));
console.log('✅ version.json updated:', buildTime);
