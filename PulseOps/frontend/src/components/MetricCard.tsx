import { useId, type ReactNode } from 'react';
import { Info } from 'lucide-react';

interface MetricCardProps {
  label: string;
  value: string;
  detail: string;
  icon: ReactNode;
  tooltip: string;
  active?: boolean;
  activeHint?: string;
  onClick?: () => void;
}

export default function MetricCard({
  label,
  value,
  detail,
  icon,
  tooltip,
  active = false,
  activeHint,
  onClick,
}: MetricCardProps) {
  const tooltipId = useId();

  return (
    <div className="metric-card-wrap">
      <button
        type="button"
        className={`metric-card ${active ? 'metric-card-active' : ''}`}
        aria-pressed={active}
        aria-describedby={tooltipId}
        onClick={onClick}
      >
        <div className="metric-top">
          <span className="metric-label-row">
            {label}
            <span className="metric-info-icon" aria-hidden="true">
              <Info size={13} />
            </span>
          </span>
          <span className="metric-icon">{icon}</span>
        </div>
        <strong>{value}</strong>
        <div className="metric-bottom">
          <small>{detail}</small>
          {active && activeHint && <span className="metric-active-pill">{activeHint}</span>}
        </div>
      </button>
      <div id={tooltipId} role="tooltip" className="metric-tooltip">
        {tooltip}
      </div>
    </div>
  );
}
