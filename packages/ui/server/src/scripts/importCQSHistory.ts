import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createCQSHistoryAccess } from '../services/cqs/historyAccess';
import { importCQSHistory } from '../services/cqs/importHistory';

dotenv.config({ path: path.resolve(__dirname, '../../../../../.env'), quiet: true });

async function main() {
  const { values } = parseArgs({ options: { input: { type: 'string' }, source: { type: 'string', default: 'import' } } });
  if (!values.input || !['kite', 'yahoo', 'import'].includes(values.source!)) throw new Error('Usage: npm run history:import -- --input verified-dataset.json --source kite|yahoo|import');
  const data = JSON.parse(fs.readFileSync(path.resolve(values.input), 'utf8'));
  const { archive } = createCQSHistoryAccess();
  console.log(JSON.stringify(await importCQSHistory(data, archive, values.source as 'kite' | 'yahoo' | 'import'), null, 2));
}

main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
