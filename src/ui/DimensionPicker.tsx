import { DIM_GROUPS, DIM_OPTIONS } from '../data/dimensions'
import { useApp } from '../state/store'

/** Choose which dimension labels the canvas shows. Used by the Model and Build views. */
export function DimensionPicker({ hasRod = true }: { hasRod?: boolean }) {
  const dims = useApp((s) => s.dims)
  const setDim = useApp((s) => s.setDim)
  const setDims = useApp((s) => s.setDims)
  return (
    <div className="dimpanel" aria-label="Choose dimensions to show">
      {DIM_GROUPS.map((g) => {
        const opts = DIM_OPTIONS.filter((o) => o.group === g && (hasRod || o.key !== 'rod'))
        const all = opts.every((o) => dims[o.key])
        return (
          <div key={g}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b>{g}</b>
              <button className="btn small" onClick={() => setDims(opts.map((o) => o.key), !all)}>{all ? 'Hide all' : 'Show all'}</button>
            </div>
            <div className="toggles" style={{ marginTop: 6 }}>
              {opts.map((o) => (
                <button key={o.key} className="toggle" aria-pressed={dims[o.key]} onClick={() => setDim(o.key, !dims[o.key])}><span className="box" aria-hidden>{dims[o.key] ? '✓' : ''}</span>{o.label}</button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
