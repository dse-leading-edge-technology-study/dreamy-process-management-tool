import ui from '../../shared/ui/ui.module.css'
import styles from './processes.module.css'

/** Marks a value that is aggregated from child processes. */
export function AggregatedMark({ label }: { label: string }) {
  return (
    <span className={styles.aggregatedMark}>
      <span aria-hidden="true">Σ</span>
      <span className={ui.visuallyHidden}>{label}</span>
    </span>
  )
}
