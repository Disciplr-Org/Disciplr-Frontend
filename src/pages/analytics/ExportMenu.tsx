import { Download } from 'lucide-react'
import { useT } from '../../i18n'

export type ExportMenuProps = {
  onExportCsv: () => void
  onExportPdf: () => void
  csvDisabled: boolean
  isExportLoading: boolean
  exportError: string | null
}

export function ExportMenu({
  onExportCsv,
  onExportPdf,
  csvDisabled,
  isExportLoading,
  exportError,
}: ExportMenuProps) {
  const t = useT()
  return (
    <>
      <button className="action-btn" onClick={onExportCsv} disabled={csvDisabled}>
        <Download size={14} /> {t('analytics.export.csv')}
      </button>
      <button className="action-btn" onClick={onExportPdf} disabled={isExportLoading}>
        <Download size={14} />{' '}
        {isExportLoading ? t('analytics.export.loading') : t('analytics.export.pdf')}
      </button>
      {exportError && <div className="analytics-export-error">{exportError}</div>}
    </>
  )
}
