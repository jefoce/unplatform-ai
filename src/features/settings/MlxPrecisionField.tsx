'use client'

import { MLX_LOAD_BITS, type MlxLoadBits } from '@/core/mlx/installed-model'

import { MlxChoiceField } from './MlxChoiceField'

const AS_STORED = 'stored'

const LABELS = {
  [AS_STORED]: 'As downloaded',
  ...Object.fromEntries(
    MLX_LOAD_BITS.map((bits) => {
      return [String(bits), `${bits} bit`]
    }),
  ),
}

interface MlxPrecisionFieldProps {
  value: MlxLoadBits | null
  onChange: (bits: MlxLoadBits | null) => void
}

/** Bits a model is reduced to while it loads. */
export function MlxPrecisionField(props: MlxPrecisionFieldProps) {
  const handleChange = (value: string) => {
    const found = MLX_LOAD_BITS.find((bits) => {
      return String(bits) === value
    })

    props.onChange(found ?? null)
  }

  return (
    <MlxChoiceField
      label="Precision while loading"
      options={Object.keys(LABELS)}
      labels={LABELS}
      value={String(props.value ?? AS_STORED)}
      onChange={handleChange}
    />
  )
}
