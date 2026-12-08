import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CQSDataSet, fetchCQSMarketData } from '../services/cqs/marketData';
import { runCQSBacktest } from '../services/cqs/runCQSBacktest';
import { CQSHistorySelection } from '../services/cqs/historyAccess';
import { resolveCQSMacroPolicy } from '../services/cqs/macroPolicy';

dotenv.config({ path: path.resolve(__dirname, '../../../../../.env'), quiet: true });

async function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string' }, output: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' },
    symbol: { type: 'string', default: '^NSEI' }, capital: { type: 'string' }, quantity: { type: 'string' },
    slippage: { type: 'string' }, 'commission-order': { type: 'string' }, 'commission-unit': { type: 'string' },
    direction: { type: 'string', default: 'both' },
    'history-source': { type: 'string', default: 'auto' },
    'macro-policy': { type: 'string' }, 'macro-seed': { type: 'string' },
    'target1-booking': { type: 'string', default: 'none' }, 'quantity-step': { type: 'string', default: '1' },
    'entry-trigger': { type: 'string', default: 'persistent' },
  } });
  if (!values.start || !values.end || !values.capital || !values.quantity || !values.slippage
    || values['commission-order'] === undefined || values['commission-unit'] === undefined) {
    throw new Error('Required: --start YYYY-MM-DD --end YYYY-MM-DD --capital N --quantity N --slippage N --commission-order N --commission-unit N. Optional: --input dataset.json --output result.json --direction both|long|short');
  }
  if (!['long', 'short', 'both'].includes(values.direction!)) throw new Error('Direction must be long, short or both');
  if (!['none', 'half'].includes(values['target1-booking']!)) throw new Error('Target-one booking must be none or half');
  if (!['persistent', 'setup-edge'].includes(values['entry-trigger']!)) throw new Error('Entry trigger must be persistent or setup-edge');
  if (!['auto', 'kite', 'yahoo', 'cache'].includes(values['history-source']!)) throw new Error('History source must be auto, kite, yahoo or cache');
  if (values['macro-seed'] && values['macro-policy'] !== 'provider-daily') throw new Error('--macro-seed requires --macro-policy provider-daily');
  const input: CQSDataSet | undefined = values.input ? JSON.parse(fs.readFileSync(path.resolve(values.input), 'utf8')) : undefined;
  const macroPolicy = values['macro-policy'] || values['macro-seed'] || !input?.macroPolicy
    ? resolveCQSMacroPolicy(values['macro-policy'], values['macro-seed']) : input.macroPolicy;
  const data: CQSDataSet = input
    ? { ...input, startDate: values.start, endDate: values.end, macroPolicy }
    : await fetchCQSMarketData(values.symbol!, values.start, values.end, values['history-source'] as CQSHistorySelection, macroPolicy);
  const result = runCQSBacktest(data, { capital: Number(values.capital), quantity: Number(values.quantity),
    slippageRate: Number(values.slippage), commissionPerOrder: Number(values['commission-order']),
    commissionPerUnit: Number(values['commission-unit']) }, { direction: values.direction as 'long' | 'short' | 'both',
      target1Booking: values['target1-booking'] as 'none' | 'half', quantityStep: Number(values['quantity-step']),
      entryTrigger: values['entry-trigger'] as 'persistent' | 'setup-edge' });
  const outputPath = values.output ? path.resolve(values.output) : undefined;
  const inputPath = outputPath ? `${outputPath.replace(/\.json$/i, '')}.input.json` : undefined;
  if (outputPath && inputPath) {
    if (outputPath === inputPath || (values.input && outputPath === path.resolve(values.input))) {
      throw new Error('Result output must not overwrite the input dataset');
    }
    fs.writeFileSync(outputPath, JSON.stringify(result, null, 2) + '\n');
    fs.writeFileSync(inputPath, JSON.stringify(data, null, 2) + '\n');
  }
  const { trades, ...report } = result.report;
  console.log(JSON.stringify({ report, variant: result.research.variant, macroPolicy: result.research.macroPolicy,
    coverage: result.research.coverage,
    entryTrigger: result.research.entryTriggerPolicy, suppressedEntryDecisions: result.research.suppressedEntryDecisions,
    byDirection: result.research.byDirection, bySetup: result.research.bySetup, benchmark: result.research.benchmark,
    output: outputPath, inputDataset: inputPath }, null, 2));
}

main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
