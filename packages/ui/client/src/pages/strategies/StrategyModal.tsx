import React from 'react';
import { Button, Input, Select } from '../../components/atoms';
import { AVAILABLE_STRATEGIES, TIMEFRAME_INTERVALS } from './availableStrategies';

interface StrategyModalProps {
  isEditMode: boolean;
  formName: string;
  setFormName: (val: string) => void;
  formBaseType: string;
  handleBaseTypeChange: (val: string) => void;
  formInterval: string;
  setFormInterval: (val: string) => void;
  formParameters: Record<string, any>;
  setFormParameters: (val: any) => void;
  handleSave: (e: React.FormEvent) => void;
  setShowModal: (val: boolean) => void;
}

export function StrategyModal({
  isEditMode, formName, setFormName, formBaseType, handleBaseTypeChange,
  formInterval, setFormInterval, formParameters, setFormParameters,
  handleSave, setShowModal
}: StrategyModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content">
        <h2 className="text-lg font-bold mb-4 text-foreground">{isEditMode ? 'Edit Strategy' : 'Create Strategy'}</h2>
        <form onSubmit={handleSave} className="flex flex-col gap-1">
          <Input
            label="Strategy Name"
            type="text"
            placeholder="e.g. Pivot Trend Intraday 15m"
            value={formName}
            onChange={e => setFormName(e.target.value)}
            required
          />

          <Select
            label="Base Strategy Type"
            value={formBaseType}
            onChange={e => handleBaseTypeChange(e.target.value)}
          >
            {Object.entries(AVAILABLE_STRATEGIES).map(([k, v]: any) => (
              <option key={k} value={k}>{v.name}</option>
            ))}
          </Select>

          <Select
            label="Timeframe Interval"
            value={formInterval}
            onChange={e => setFormInterval(e.target.value)}
          >
            {TIMEFRAME_INTERVALS.map(intv => (
              <option key={intv} value={intv}>{intv}</option>
            ))}
          </Select>

          <div className="form-group flex items-center gap-2 mb-4 mt-2">
            <input
              type="checkbox"
              id="field-tradeOptions"
              checked={!!formParameters.tradeOptions}
              onChange={e => setFormParameters((prev: any) => ({ ...prev, tradeOptions: e.target.checked }))}
              className="w-4 h-4 cursor-pointer rounded-none border-slate-300 dark:border-slate-700 accent-primary"
            />
            <label htmlFor="field-tradeOptions" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/80 cursor-pointer select-none">
              Execute over derivatives (Options)
            </label>
          </div>

          <div className="flex flex-col gap-2">
            {AVAILABLE_STRATEGIES[formBaseType]?.paramSchema.map((param: any) => {
              // Conditional visibility checks
              if (param.name === 'trendFilterInterval' && !formParameters.useTrendFilter) {
                return null;
              }
              if ((param.name === 'atrPeriod' || param.name === 'stopLossMultiplier') &&
                  (formParameters.stopLossType === 'none' || formParameters.stopLossType === 'pivot')) {
                return null;
              }

              if (param.type === 'boolean') {
                return (
                  <div key={param.name} className="form-group flex items-center gap-2 mb-2">
                    <input
                      type="checkbox"
                      id={`param-${param.name}`}
                      checked={!!(formParameters[param.name] ?? param.default)}
                      onChange={e => setFormParameters((prev: any) => ({ ...prev, [param.name]: e.target.checked }))}
                      className="w-4 h-4 cursor-pointer rounded-none border-slate-300 dark:border-slate-700 accent-primary"
                    />
                    <label htmlFor={`param-${param.name}`} className="text-xs font-medium text-muted-foreground/80 cursor-pointer select-none">
                      {param.label}
                    </label>
                  </div>
                );
              }

              if (param.type === 'select') {
                return (
                  <Select
                    key={param.name}
                    label={param.label}
                    value={formParameters[param.name] ?? param.default}
                    onChange={e => setFormParameters((prev: any) => ({ ...prev, [param.name]: e.target.value }))}
                  >
                    {param.options?.map((opt: any) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </Select>
                );
              }

              return (
                <Input
                  key={param.name}
                  label={param.label}
                  type="number"
                  step="any"
                  value={formParameters[param.name] ?? param.default}
                  onChange={e => setFormParameters((prev: any) => ({ ...prev, [param.name]: Number(e.target.value) }))}
                  required
                />
              );
            })}
          </div>

          <div className="modal-actions flex justify-end gap-2 mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit">Save Strategy</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
