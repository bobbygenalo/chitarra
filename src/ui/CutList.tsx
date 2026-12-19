import { C } from '../data/constants'
import { cutPlan, type CutPiece } from '../geometry/cuts'
import { fmtLen, type Units } from '../geometry/units'

const FILL: Record<CutPiece['kind'], string> = { end: '#e9c98c', side: '#dcb67f', test: '#f0e2c2', offcut: '#e6dfcf', waste: '#cfc8b7', leftover: '#d9d2c1' }

/** MAT-8: to-scale diagram of the raw board with every crosscut and rip; it updates with side length. */
export function CutList({ sideLength, sideHeight, units }: { sideLength: number; sideHeight: number; units: Units }) {
  const p = cutPlan(sideLength, sideHeight)
  const { length: bl, width: bw } = p.board
  const f = (v: number) => fmtLen(v, units)
  const pad = 2.2
  return (
    <section className="panel cutlist" aria-label="Cut list">
      <h2>Cut list</h2>
      <svg viewBox={`${-1.2} ${-pad - 1.2} ${bl + 2.4} ${bw + pad * 2 + 1.4}`} role="img" aria-label={`Board ${f(bl)} by ${f(bw)} with every crosscut and rip, drawn to scale`}>
        <rect x={0} y={0} width={bl} height={bw} fill="#f6efe0" stroke="#17140f" strokeWidth={0.1} />
        {p.pieces.map((pc) => (
          <g key={pc.id}>
            <rect x={pc.x} y={pc.y} width={pc.w} height={pc.h} fill={FILL[pc.kind]} stroke="#17140f" strokeWidth={0.06} strokeDasharray={pc.kind === 'waste' || pc.kind === 'leftover' || pc.kind === 'offcut' ? '0.35 0.25' : undefined} />
            {pc.w > 2.2 && pc.h > 0.9 && (
              <text x={pc.x + pc.w / 2} y={pc.y + pc.h / 2 + 0.35} textAnchor="middle" fontSize={pc.h < 1.6 ? 0.8 : 1.15} fontWeight={800} fill="#17140f">
                {pc.w > 8 ? `${pc.label} ${f(pc.w)} × ${f(Math.min(pc.h, 9.5))}` : pc.label}
              </text>
            )}
          </g>
        ))}
        {/* reference edge */}
        <line x1={0} y1={0} x2={bl} y2={0} stroke="#d62828" strokeWidth={0.28} />
        <text x={bl - 0.4} y={-0.5} textAnchor="end" fontSize={0.95} fontWeight={800} fill="#8f1010">Reference edge</text>
        {/* cut lines with measurements */}
        {p.cuts.map((c) => c.axis === 'cross'
          ? <g key={c.id}><line x1={c.at + p.kerf / 2} x2={c.at + p.kerf / 2} y1={c.from - 0.3} y2={c.to + 0.3} stroke="#d62828" strokeWidth={0.16} />
              {c.id === 'x1' && <text x={c.at} y={bw + 1.5} textAnchor="middle" fontSize={1.15} fontWeight={800} fill="#8f1010">Crosscut at {f(p.firstCrosscut)}</text>}
            </g>
          : <g key={c.id}><line x1={c.from - 0.3} x2={c.to + 0.3} y1={c.at + p.kerf / 2} y2={c.at + p.kerf / 2} stroke="#d62828" strokeWidth={0.16} />
              <text x={-0.35} y={c.at + 0.4} textAnchor="end" fontSize={0.95} fontWeight={800} fill="#8f1010">rip {f(c.id === 'r1' ? C.endHeight : sideHeight)}</text>
            </g>)}
        <text x={0} y={bw + 1.5} fontSize={1} fill="#4d463a" fontWeight={700}>{f(bl)} × {f(bw)} × {f(C.thickness)} board · kerf {f(p.kerf)}</text>
      </svg>
      <table>
        <thead><tr><th>Piece</th><th>Size (L × W × T)</th><th>Qty</th><th>Step</th></tr></thead>
        <tbody>
          <tr><td>End (front, back)</td><td>{f(C.endLength)} × {f(C.endHeight)} × {f(C.thickness)}</td><td>2</td><td>5</td></tr>
          <tr><td>Side</td><td>{f(sideLength)} × {f(sideHeight)} × {f(C.thickness)}</td><td>2</td><td>6</td></tr>
          <tr><td>Test stock</td><td>about {f(p.testStockLength)} × {f(C.endHeight)} × {f(C.thickness)}</td><td>1</td><td>5</td></tr>
          <tr><td>Spare offcut</td><td>about {f(p.offcutLength)} × {f(bw)} × {f(C.thickness)}</td><td>1</td><td>2</td></tr>
          <tr><td>Waste strip</td><td>about {f(p.wasteWidth)} wide</td><td>1</td><td>4</td></tr>
        </tbody>
      </table>
    </section>
  )
}
