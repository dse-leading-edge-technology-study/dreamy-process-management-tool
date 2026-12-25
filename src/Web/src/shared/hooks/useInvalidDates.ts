import { useState } from 'react'

// A partial date is visible in Field but has the same stored value as a blank
// date. Include these drafts when deciding whether to confirm dismissal.
export function useInvalidDates() {
  const [invalidDates, setInvalidDates] = useState<string[]>([])
  const trackInvalid = (name: string) => (invalid: boolean) =>
    setInvalidDates((current) =>
      current.includes(name) === invalid
        ? current
        : invalid
          ? [...current, name]
          : current.filter((item) => item !== name),
    )
  return { invalidDates, trackInvalid }
}
