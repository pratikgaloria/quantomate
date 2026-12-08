import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { auditCQSBacktest } from '../services/cqs/auditCQSBacktest';

const { values } = parseArgs({ options: { input: { type: 'string' }, result: { type: 'string' }, output: { type: 'string' } } });
if (!values.input || !values.result || !values.output) throw new Error('Required: --input dataset.json --result result.json --output audit.json');
const output = path.resolve(values.output);
if ([values.input, values.result].some(file => path.resolve(file) === output)) throw new Error('Audit must not overwrite its inputs');
const audit = auditCQSBacktest(JSON.parse(fs.readFileSync(values.input, 'utf8')), JSON.parse(fs.readFileSync(values.result, 'utf8')));
fs.writeFileSync(output, JSON.stringify(audit, null, 2) + '\n');
console.log(JSON.stringify(audit, null, 2));
