import { useMemo } from 'react';

// SVG stadium constants
const CX = 400, CY = 250;
const INNER_RX = 230, INNER_RY = 145; // inner playing field oval
const GATE_RX = 305, GATE_RY = 200;   // gate center positions
const GATE_W = 60, GATE_H = 28;

function densityColor(density) {
  if (density >= 80) return '#ef4444';
  if (density >= 60) return '#f59e0b';
  return '#10b981';
}

function cbDotColor(state) {
  if (state === 'OPEN') return '#ef4444';
  if (state === 'HALF_OPEN') return '#f59e0b';
  return '#10b981';
}

// Precompute gate positions and tangent rotations for the 12 zones
function buildGateLayout() {
  return Array.from({ length: 12 }, (_, i) => {
    const theta = ((i * 30 - 90) * Math.PI) / 180;
    const x = CX + GATE_RX * Math.cos(theta);
    const y = CY + GATE_RY * Math.sin(theta);
    // tangent angle so rect lies flat against the oval perimeter
    const rotDeg =
      (Math.atan2(GATE_RY * Math.cos(theta), -GATE_RX * Math.sin(theta)) * 180) /
      Math.PI;
    return { x, y, rotDeg };
  });
}

const GATE_LAYOUT = buildGateLayout();

export default function HeatMap({ zones, circuitStates }) {
  // Build a quick id→zone lookup so we render in gate order (GATE_1..12)
  const zoneMap = useMemo(() => {
    const m = {};
    zones.forEach((z) => (m[z.id] = z));
    return m;
  }, [zones]);

  return (
    <svg
      viewBox="0 0 800 500"
      style={{ width: '100%', height: '100%', display: 'block' }}
      aria-label="Stadium heatmap"
    >
      {/* ── Outer stadium shell ── */}
      <ellipse
        cx={CX} cy={CY}
        rx={GATE_RX + GATE_H * 0.8} ry={GATE_RY + GATE_H * 0.8}
        fill="#111827"
        stroke="#2a2d3a"
        strokeWidth={2}
      />

      {/* ── Stands ring ── */}
      <ellipse
        cx={CX} cy={CY}
        rx={INNER_RX + 48} ry={INNER_RY + 48}
        fill="#1a2236"
        stroke="#2a3a55"
        strokeWidth={1}
      />

      {/* ── Playing field ── */}
      <ellipse
        cx={CX} cy={CY}
        rx={INNER_RX} ry={INNER_RY}
        fill="#166534"
        stroke="#15803d"
        strokeWidth={1.5}
      />

      {/* ── Pitch markings ── */}
      <ellipse cx={CX} cy={CY} rx={100} ry={62} fill="none" stroke="#15803d" strokeWidth={1} />
      <line x1={CX} y1={CY - 62} x2={CX} y2={CY + 62} stroke="#15803d" strokeWidth={1} />
      <rect x={CX - 14} y={CY - 10} width={28} height={20} fill="none" stroke="#15803d" strokeWidth={1} rx={2} />

      {/* ── Gate zones ── */}
      {Array.from({ length: 12 }, (_, i) => {
        const id = `GATE_${i + 1}`;
        const zone = zoneMap[id];
        const { x, y, rotDeg } = GATE_LAYOUT[i];
        const density = zone ? zone.density : 0;
        const cbState = circuitStates[id]?.state || 'CLOSED';
        const fillColor = densityColor(density);
        const isOpen = cbState === 'OPEN';

        return (
          <g
            key={id}
            transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rotDeg.toFixed(1)})`}
            style={{ transition: 'all 300ms ease' }}
          >
            {/* Gate rectangle */}
            <rect
              x={-GATE_W / 2}
              y={-GATE_H / 2}
              width={GATE_W}
              height={GATE_H}
              rx={5}
              fill={fillColor}
              fillOpacity={0.88}
              stroke={isOpen ? '#ef4444' : '#0f1117'}
              strokeWidth={isOpen ? 2 : 1}
            />

            {/* Zone label */}
            <text
              x={0} y={-4}
              textAnchor="middle"
              fill="white"
              fontSize={7}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
              style={{ userSelect: 'none' }}
            >
              {id.replace('_', ' ')}
            </text>

            {/* Density % */}
            <text
              x={0} y={7}
              textAnchor="middle"
              fill="white"
              fontSize={8}
              fontFamily="JetBrains Mono, monospace"
              style={{ userSelect: 'none' }}
            >
              {zone ? Math.round(density) : '--'}%
            </text>

            {/* Circuit breaker state dot */}
            <circle
              cx={GATE_W / 2 - 5}
              cy={-GATE_H / 2 + 5}
              r={4}
              fill={cbDotColor(cbState)}
              opacity={0.95}
            />
          </g>
        );
      })}

      {/* ── Centre label ── */}
      <text
        x={CX} y={CY - 8}
        textAnchor="middle"
        fill="#15803d"
        fontSize={11}
        fontWeight={600}
        fontFamily="JetBrains Mono, monospace"
        opacity={0.7}
      >
        M. CHINNASWAMY
      </text>
      <text
        x={CX} y={CY + 8}
        textAnchor="middle"
        fill="#15803d"
        fontSize={10}
        fontFamily="JetBrains Mono, monospace"
        opacity={0.5}
      >
        BENGALURU
      </text>
    </svg>
  );
}
