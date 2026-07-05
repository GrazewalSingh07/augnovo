import { COMPARE_FEATURES } from '@/constants/billing';

const COLUMNS = ['Feature', 'Free', 'Starter ($19)', 'Pro ($49)', 'Business ($199)'] as const;
const COL_KEYS = ['feature', 'free', 'starter', 'pro', 'business'] as const;

export default function CompareFeatures() {
  return (
    <div>
      <h2 className="text-white text-xl font-bold mb-5">Compare Features</h2>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Header */}
        <div className="grid grid-cols-5 gap-4 px-6 py-4 border-b border-border">
          {COLUMNS.map((col) => (
            <p key={col} className={`text-sm font-semibold ${col === 'Feature' ? 'text-muted' : 'text-white'}`}>
              {col}
            </p>
          ))}
        </div>

        {/* Rows */}
        {COMPARE_FEATURES.map((row, i) => (
          <div
            key={row.feature}
            className={`grid grid-cols-5 gap-4 px-6 py-3.5 ${i < COMPARE_FEATURES.length - 1 ? 'border-b border-border' : ''}`}
          >
            {COL_KEYS.map((key) => {
              const val = row[key];
              const isFeatureCol = key === 'feature';
              const isBusiness = key === 'business';
              return (
                <p
                  key={key}
                  className={`text-sm ${
                    isFeatureCol ? 'text-muted' :
                    isBusiness ? 'text-white font-semibold' :
                    val === '✓' ? 'text-accent' :
                    val === '—' ? 'text-dim' :
                    'text-muted'
                  }`}
                >
                  {val}
                </p>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
