import styles from './processes.module.css'

/** Marks a value that is aggregated from child processes. */
export function AggregatedMark({ label }: { label: string }) {
  return (
    <abbr className={styles.aggregatedMark} title={label} aria-label={label}>
      Σ
    </abbr>
  )
}
