import { useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, Check, Info, RotateCcw, ShieldCheck } from 'lucide-react';
import type { AlertItem, StatusFilter } from '../utils/analytics';

interface AlertCenterProps {
  alerts: AlertItem[];
  acknowledgedIds: ReadonlySet<string>;
  onToggleAcknowledge: (id: string) => void;
  onResetAcknowledgements: () => void;
  onJumpToAlert: (alert: { service: string | null; date: string | null; filterStatus?: StatusFilter }) => void;
  loading: boolean;
  error: string;
}

export default function AlertCenter({
  alerts,
  acknowledgedIds,
  onToggleAcknowledge,
  onResetAcknowledgements,
  onJumpToAlert,
  loading,
  error,
}: AlertCenterProps) {
  const [showUnackedOnly, setShowUnackedOnly] = useState(false);

  const unackedCount = useMemo(
    () => alerts.filter((a) => !acknowledgedIds.has(a.id)).length,
    [alerts, acknowledgedIds],
  );

  const visibleAlerts = useMemo(
    () => (showUnackedOnly ? alerts.filter((a) => !acknowledgedIds.has(a.id)) : alerts),
    [alerts, acknowledgedIds, showUnackedOnly],
  );

  const renderIcon = (severity: AlertItem['severity']) => {
    if (severity === 'critical') return <AlertOctagon size={15} />;
    if (severity === 'warning') return <AlertTriangle size={15} />;
    return <Info size={15} />;
  };

  return (
    <article id="quality" className="panel quality-panel">
      <div className="panel-heading">
        <div>
          <h2>Alert center</h2>
          <p>Data-quality warnings &amp; ingestion notices</p>
        </div>
        <span className={`issue-count ${unackedCount === 0 && !error && !loading ? 'issue-count-clear' : ''}`}>
          {error ? 'Unavailable' : `${unackedCount} active`}
        </span>
      </div>

      {alerts.length > 0 && (
        <div className="alert-controls">
          <div className="alert-tabs" role="group" aria-label="Alert filter">
            <button
              type="button"
              className={`chip-button ${!showUnackedOnly ? 'chip-active' : ''}`}
              aria-pressed={!showUnackedOnly}
              onClick={() => setShowUnackedOnly(false)}
            >
              All ({alerts.length})
            </button>
            <button
              type="button"
              className={`chip-button ${showUnackedOnly ? 'chip-active' : ''}`}
              aria-pressed={showUnackedOnly}
              onClick={() => setShowUnackedOnly(true)}
            >
              Unacknowledged ({unackedCount})
            </button>
          </div>
          {acknowledgedIds.size > 0 && (
            <button
              type="button"
              className="link-button"
              onClick={onResetAcknowledgements}
            >
              <RotateCcw size={12} /> Reset
            </button>
          )}
        </div>
      )}

      <div className="quality-list">
        {visibleAlerts.length > 0 ? (
          visibleAlerts.map((alert) => {
            const acked = acknowledgedIds.has(alert.id);
            return (
              <div
                className={`alert-card alert-${alert.severity} ${acked ? 'alert-acked' : ''}`}
                key={alert.id}
              >
                <div className="alert-card-top">
                  <span className={`severity-pill severity-${alert.severity}`}>
                    {renderIcon(alert.severity)}
                    {alert.severity}
                  </span>
                  <button
                    type="button"
                    className={`ack-button ${acked ? 'ack-button-done' : ''}`}
                    aria-pressed={acked}
                    onClick={() => onToggleAcknowledge(alert.id)}
                  >
                    <Check size={12} />
                    {acked ? 'Acknowledged' : 'Acknowledge'}
                  </button>
                </div>
                <strong className="alert-title">{alert.title}</strong>
                <p className="alert-detail">{alert.detail}</p>
                {(alert.service || alert.date) && (
                  <div className="alert-meta">
                    <button
                      type="button"
                      className="alert-target-chip"
                      onClick={() =>
                        onJumpToAlert({
                          service: alert.service,
                          date: alert.date,
                          filterStatus: alert.filterStatus,
                        })
                      }
                    >
                      {alert.service ?? 'All services'}
                      {alert.date ? ` · ${alert.date}` : ''}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        ) : error ? (
          <div className="quality-item">
            <span className="quality-icon"><AlertTriangle size={16} /></span>
            <span>Quality checks unavailable while disconnected from the API.</span>
          </div>
        ) : loading ? (
          <div className="quality-ok">Checking dataset quality…</div>
        ) : showUnackedOnly && alerts.length > 0 ? (
          <div className="quality-ok">
            <ShieldCheck size={18} /> All current alerts acknowledged for this session.
          </div>
        ) : (
          <div className="quality-ok">
            <ShieldCheck size={18} /> No data quality issues detected.
          </div>
        )}
      </div>

      <div className="quality-note">
        <b>Audit guarantee</b>
        <p>
          Acknowledging alerts only updates your current browser session. Source records are never deleted or reassigned.
        </p>
      </div>
    </article>
  );
}
