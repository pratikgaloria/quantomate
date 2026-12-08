import { BarSeries, IndicatorBase, Series } from '@quantomate/core';
import { calculateCQSState } from './state';
import { CQSState } from './types';

/** Full confirmed-state output, aligned with input candles; first value missing. */
export class CQSStateIndicator extends IndicatorBase<Record<string, never>, CQSState | undefined> {
  constructor(name = 'CQSState') {
    super(name, {});
  }

  calculate(series: BarSeries): Series<CQSState | undefined> {
    const states: Array<CQSState | undefined> = [];
    let previousState: CQSState | undefined;
    for (let index = 0; index < series.length; index++) {
      if (index === 0) {
        states.push(undefined);
        continue;
      }
      previousState = calculateCQSState(series.at(index - 1)!, series.at(index)!, previousState);
      states.push(previousState);
    }
    return new Series(states, false);
  }
}
