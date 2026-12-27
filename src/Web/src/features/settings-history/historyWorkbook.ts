// History can have stricter permissions than the general file and job lists.
// Build this file for the current reader without putting it into shared jobs.
export async function historyWorkbook(headers: string[], rows: string[][]) {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('history', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  sheet.addRow(headers)
  sheet.getRow(1).font = { bold: true }
  sheet.autoFilter = { from: 'A1', to: 'H1' }
  for (const values of rows) {
    const row = sheet.addRow(values)
    row.eachCell((cell) => {
      cell.numFmt = '@'
      cell.alignment = { wrapText: true, vertical: 'top' }
    })
  }
  sheet.columns.forEach((column, index) => {
    column.width = [24, 23, 26, 36, 20, 28, 38, 38][index]
  })
  const bytes = await workbook.xlsx.writeBuffer()
  return {
    fileName: 'settings-history.xlsx',
    blob: new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  }
}
