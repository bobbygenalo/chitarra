import { C } from '../data/constants'
import { durability } from '../geometry/durability'
import { APEX_FLAT, END_PROFILES, endCutSize, endProfile, outsideDrop, profilePolygon, type EndProfileId } from '../geometry/profile'
import { fmtLen } from '../geometry/units'
import { useApp } from '../state/store'

/** Two small drawings of the chosen profile: the cross-section through the end, and the top seen from above. */
function ProfilePreview({ id, size }: { id: EndProfileId; size: number }) {
  const t = C.thickness, h = C.endHeight, hy = h / 2
  const poly = profilePolygon(id, t, h, size)
  const top = hy
  // cross-section: only the top 1.2 in. of the board, outside face on the right
  const pts = poly.map(([x, y]) => `${x},${top - y}`).join(' ')
  const cut = endCutSize(id, size, t)
  const p = endProfile(id)
  // plan view: thickness across (outside on the right), length down; slices drawn as dashed lines
  const L = 2.4
  return (
    <div className="profile-preview" aria-hidden>
      <svg viewBox={`${-0.75} ${-0.25} 1.5 1.55`} role="img" aria-label="Cross-section of the top of an end board">
        <polygon points={pts} fill="#e9c98c" stroke="#17140f" strokeWidth={0.02} />
        <text x={0.42} y={1.2} fontSize={0.13} fontWeight={800} textAnchor="middle" fill="#4d463a">outside</text>
        <text x={-0.38} y={1.2} fontSize={0.13} fontWeight={800} textAnchor="middle" fill="#4d463a">opening</text>
      </svg>
      <svg viewBox={`${-0.75} ${-0.2} 1.5 ${L + 0.4}`} role="img" aria-label="Top of an end board seen from above">
        <rect x={-0.5} y={0} width={1} height={L} fill="#f1d7a3" stroke="#17140f" strokeWidth={0.02} />
        {p.shape === 'round' && <line x1={0.5 - size} y1={0} x2={0.5 - size} y2={L} stroke="#d62828" strokeWidth={0.025} strokeDasharray="0.06 0.04" />}
        {p.shape === 'ridge' && [-APEX_FLAT / 2, APEX_FLAT / 2].map((x) => <line key={x} x1={x} y1={0} x2={x} y2={L} stroke="#d62828" strokeWidth={0.025} strokeDasharray="0.06 0.04" />)}
        {p.shape === 'ramp' && <line x1={-0.5 + APEX_FLAT} y1={0} x2={-0.5 + APEX_FLAT} y2={L} stroke="#d62828" strokeWidth={0.025} strokeDasharray="0.06 0.04" />}
        {cut > 0 && <><line x1={-0.5} y1={cut} x2={0.5} y2={cut} stroke="#d62828" strokeWidth={0.025} strokeDasharray="0.06 0.04" /><line x1={-0.5} y1={L - cut} x2={0.5} y2={L - cut} stroke="#d62828" strokeWidth={0.025} strokeDasharray="0.06 0.04" /></>}
        <text x={0} y={L / 2} fontSize={0.13} fontWeight={800} textAnchor="middle" fill="#4d463a" transform={`rotate(-90 0 ${L / 2})`}>top</text>
      </svg>
    </div>
  )
}

/** Choose the profile for the top of both end boards; the model, grooves, wire paths, step text and materials follow. */
export function EndProfilePicker({ showSize = true }: { showSize?: boolean }) {
  const cfg = useApp((s) => s.cfg)
  const setCfg = useApp((s) => s.setCfg)
  const p = endProfile(cfg.endProfile)
  const f = (v: number) => fmtLen(v, cfg.units)
  return (
    <div className="profilepicker">
      <div className="profile-list" role="radiogroup" aria-label="End profile">
        {END_PROFILES.map((o) => (
          <button key={o.id} className="toggle" role="radio" aria-checked={cfg.endProfile === o.id} aria-pressed={cfg.endProfile === o.id} onClick={() => setCfg({ endProfile: o.id })}>
            <span className="box" aria-hidden>{cfg.endProfile === o.id ? '●' : ''}</span>{o.label}
            <span className="score" title="Durability score out of 5">{durability(o.id, cfg.edgeSize, cfg.tension).total.toFixed(1)}</span>
          </button>
        ))}
      </div>
      <ProfilePreview id={cfg.endProfile} size={cfg.edgeSize} />
      <p className="hl">{p.blurb} Dashed red lines show where each cut starts.{p.shape !== 'round' && ` The outside face drops ${f(outsideDrop(p.id, C.thickness, cfg.edgeSize))}; the ${f(APEX_FLAT)} flat at the point is the string seat.`}</p>
      <DurabilityBreakdown />
      {showSize && p.shape === 'round' && (
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <button className="btn" aria-label="Smaller edge" disabled={cfg.edgeSize <= C.edgeSizeMin + 1e-9} onClick={() => setCfg({ edgeSize: cfg.edgeSize - C.edgeSizeStep })}>−</button>
          <b style={{ flex: 1, textAlign: 'center' }}>Radius {f(cfg.edgeSize)}</b>
          <button className="btn" aria-label="Larger edge" disabled={cfg.edgeSize >= C.edgeSizeMax - 1e-9} onClick={() => setCfg({ edgeSize: cfg.edgeSize + C.edgeSizeStep })}>+</button>
        </div>
      )}
    </div>
  )
}

/** The durability score of the selected profile, criterion by criterion. */
function DurabilityBreakdown() {
  const cfg = useApp((s) => s.cfg)
  const d = durability(cfg.endProfile, cfg.edgeSize, cfg.tension)
  return (
    <div className="durability" aria-label="Durability score">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b>Durability {d.total.toFixed(1)} / 5</b>
      </div>
      {d.criteria.map((c) => (
        <div key={c.key} className="crit">
          <div className="row" style={{ justifyContent: 'space-between' }}><span>{c.label} <small>({Math.round(c.weight * 100)}%)</small></span><b>{c.score}</b></div>
          <div className="bar" aria-hidden><i style={{ width: `${(c.score / 5) * 100}%` }} /></div>
          <small className="hl">{c.detail}</small>
        </div>
      ))}
      <p className="hl">A reasoned estimate, not tested data. It uses your tension setting ({cfg.tension} lb per string) and the size above.</p>
    </div>
  )
}
