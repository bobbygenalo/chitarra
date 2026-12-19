/** Which dimension labels the Model canvas can show. The choice is saved on the device. */
export type DimKey = 'length' | 'width' | 'height' | 'opening' | 'span' | 'spacing' | 'drop' | 'lift' | 'edge' | 'end' | 'side' | 'rod' | 'pin' | 'screw' | 'string'

export const DIM_GROUPS = ['Frame', 'Strings', 'Materials'] as const
export const DIM_OPTIONS: { key: DimKey; label: string; group: (typeof DIM_GROUPS)[number] }[] = [
  { key: 'length', label: 'Length', group: 'Frame' },
  { key: 'width', label: 'Width', group: 'Frame' },
  { key: 'height', label: 'Height', group: 'Frame' },
  { key: 'opening', label: 'Opening', group: 'Frame' },
  { key: 'drop', label: 'Side drop', group: 'Frame' },
  { key: 'lift', label: 'Side lift', group: 'Frame' },
  { key: 'edge', label: 'End edge', group: 'Frame' },
  { key: 'span', label: 'String span', group: 'Strings' },
  { key: 'spacing', label: 'Spacing', group: 'Strings' },
  { key: 'end', label: 'Ends', group: 'Materials' },
  { key: 'side', label: 'Sides', group: 'Materials' },
  { key: 'rod', label: 'Bridge rod', group: 'Materials' },
  { key: 'pin', label: 'Zither pin', group: 'Materials' },
  { key: 'screw', label: 'Corner screw', group: 'Materials' },
  { key: 'string', label: 'Wire', group: 'Materials' },
]

export const DEFAULT_DIMS: Record<DimKey, boolean> = {
  length: true, width: true, height: true, opening: true, drop: true, lift: true, edge: true, span: true, spacing: true,
  end: false, side: false, rod: false, pin: false, screw: false, string: false,
}
