import { useEffect } from 'react';
import './StrategiesPage.scss';
import { usePageContext } from '../context/PageContext';
import { Button } from '../components/atoms';
import { StrategyCard } from './strategies/StrategyCard';
import { StrategyModal } from './strategies/StrategyModal';
import { useStrategies } from './strategies/useStrategies';

export function StrategiesPage() {
  const { setPageTitle, setToolbar } = usePageContext();
  const {
    strategies, loading, message, showModal, setShowModal, isEditMode, formName, setFormName,
    formBaseType, formInterval, setFormInterval, formParameters, setFormParameters,
    handleOpenCreate, handleOpenEdit, handleBaseTypeChange, handleSave, handleDelete
  } = useStrategies(setPageTitle);

  useEffect(() => {
    setToolbar(null);
  }, [setToolbar]);

  return (
    <div className="strategies-page">
      {message && (
        <div className={`notification-banner ${message.type}`}>
          <i className={`la ${message.type === 'success' ? 'la-check-circle' : 'la-exclamation-circle'}`}></i>
          <span>{message.text}</span>
        </div>
      )}
      <div className="strategies-layout">
        {loading ? (
          <div className="strategies-empty-state">
            <i className="la la-spinner la-spin" style={{ fontSize: '2rem' }} />
            <h4>Loading strategies...</h4>
          </div>
        ) : strategies.length === 0 ? (
          <div className="strategies-empty-state">
            <i className="la la-sliders-h" />
            <h4>No custom strategies yet</h4>
            <p>Create strategy rules by customizing parameters and choosing timeframe intervals.</p>
            <Button variant="primary" size="sm" onClick={handleOpenCreate} style={{ width: 'auto', padding: '0.45rem 1.25rem' }}>
              Create Custom Strategy
            </Button>
          </div>
        ) : (
          <div className="strategies-grid">
            <div className="strategy-item-card create-trigger-card" onClick={handleOpenCreate}>
              <div className="create-card-content flex flex-col items-center justify-center h-full text-center gap-2 cursor-pointer text-muted-foreground/60 hover:text-primary transition-colors">
                <i className="la la-plus-circle text-4xl" />
                <span className="text-sm font-semibold uppercase tracking-wider">Create Strategy</span>
              </div>
            </div>
            {strategies.map(strat => (
              <StrategyCard key={strat.id} strat={strat} handleOpenEdit={handleOpenEdit} handleDelete={handleDelete} />
            ))}
          </div>
        )}
      </div>
      {showModal && (
        <StrategyModal
          isEditMode={isEditMode} formName={formName} setFormName={setFormName} formBaseType={formBaseType}
          handleBaseTypeChange={handleBaseTypeChange} formInterval={formInterval} setFormInterval={setFormInterval}
          formParameters={formParameters} setFormParameters={setFormParameters} handleSave={handleSave} setShowModal={setShowModal}
        />
      )}
    </div>
  );
}
