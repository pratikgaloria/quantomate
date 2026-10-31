import { BarSeries } from '@quantomate/core';
import { IndicatorBase } from '@quantomate/core';
import { Series } from '@quantomate/core';

export const PIVOT_TREND_UP = 1;
export const PIVOT_TREND_DOWN = -1;
export const PIVOT_TREND_NEUTRAL = 0;

export class PivotTrend extends IndicatorBase<any, number> {
  private readonly continuousTrend: boolean;

  constructor(name = 'PivotTrend', params: { continuousTrend?: boolean | string } = {}) {
    super(name, params);
    this.continuousTrend = params.continuousTrend === true || params.continuousTrend === 'true';
  }

  calculate(series: BarSeries): Series<number> {
    const result: number[] = [];

    for (let i = 0; i < series.length; i++) {
      if (i < 1) {
        result.push(NaN);
        continue;
      }

      const prevBar = series.at(i - 1)!;
      const currentBar = series.at(i)!;

      const pivot = (prevBar.high + prevBar.low + prevBar.close) / 3;
      const resistance = 2 * pivot - prevBar.low;
      const support = 2 * pivot - prevBar.high;

      let trendVal = PIVOT_TREND_NEUTRAL;
      if (currentBar.close > resistance) {
        trendVal = PIVOT_TREND_UP;
      } else if (currentBar.close < support) {
        trendVal = PIVOT_TREND_DOWN;
      } else {
        if (this.continuousTrend && result.length > 0) {
          // Find the last non-neutral trend in result
          let lastTrend = PIVOT_TREND_NEUTRAL;
          for (let k = result.length - 1; k >= 0; k--) {
            if (result[k] !== PIVOT_TREND_NEUTRAL && !isNaN(result[k])) {
              lastTrend = result[k];
              break;
            }
          }
          trendVal = lastTrend;
        } else {
          trendVal = PIVOT_TREND_NEUTRAL;
        }
      }
      result.push(trendVal);
    }

    return new Series(result);
  }
}
