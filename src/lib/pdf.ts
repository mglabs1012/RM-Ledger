import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Lookups } from './api'
import { fieldValue, fmtDate, fmtMoney, labelOf, ownerNames, today } from './format'
import type { Execution, Settings } from './types'

function header(doc: jsPDF, s?: Settings) {
  const w = doc.internal.pageSize.getWidth()
  doc.setFont('helvetica', 'bold').setFontSize(14).text(s?.firm_name || 'RM Ledger', 14, 16)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90)
  const line2 = [s?.firm_address, s?.firm_phone, s?.firm_email].filter(Boolean).join('  ·  ')
  if (line2) doc.text(doc.splitTextToSize(line2, w - 28), 14, 21)
  doc.setDrawColor(200).line(14, 25, w - 14, 25)
  doc.setTextColor(0)
  return 31
}

export function caseSummaryPdf(e: Execution, L: Lookups) {
  const doc = new jsPDF()
  let y = header(doc, L.settings)
  doc.setFont('helvetica', 'bold').setFontSize(12).text(`Execution summary — ${e.ref_no}`, 14, y)
  y += 4
  const rows = [
    ['Bank / Branch', `${fieldValue(e, 'bank', L)} / ${fieldValue(e, 'branch', L)}`],
    ['Bank case no / Loan A/c', [e.bank_case_no, e.loan_account_no, e.application_no].filter(Boolean).join(' / ')],
    ['Bank officer', e.bank_officer ?? ''],
    ['Deed type', fieldValue(e, 'deed_type', L)],
    ['Borrower', e.borrower_name ?? ''],
    ['Owner(s)', (e.owners ?? []).map((o) => [o.name, o.father_or_husband && `S/W/D of ${o.father_or_husband}`, o.address].filter(Boolean).join(', ')).join('\n')],
    ['Loan amount', fmtMoney(e.loan_amount)],
    ['Property', [fieldValue(e, 'property_type', L), e.plot_khasra_no && `Plot/Khasra ${e.plot_khasra_no}`, e.property_address, e.village_ward, e.tehsil, e.district].filter(Boolean).join(', ')],
    ['Area', [e.area, e.area_unit].filter(Boolean).join(' ')],
    ['SRO', fieldValue(e, 'sro', L)],
    ['Execution date', fmtDate(e.execution_date)],
    ['Document no / Book / Volume / Pages', [e.document_no, e.book_no, e.volume_no, fieldValue(e, 'pages', L)].map((x) => x || '—').join(' / ')],
    ['Registration date', fmtDate(e.registration_date)],
    ['Stamp duty / Registration fee', `${fmtMoney(e.stamp_duty) || '—'} / ${fmtMoney(e.registration_fee) || '—'}`],
    ['Witness 1', [e.witness_1?.name, e.witness_1?.father_name, e.witness_1?.address].filter(Boolean).join(', ')],
    ['Witness 2', [e.witness_2?.name, e.witness_2?.father_name, e.witness_2?.address].filter(Boolean).join(', ')],
    ['Status', fieldValue(e, 'status', L)],
    ['Certified copy', fieldValue(e, 'certified_copy_status', L)],
    ['Delivered to bank', [fmtDate(e.delivered_to_bank_date), e.delivery_mode, e.courier_ref].filter(Boolean).join(' · ')],
    ['Employee', fieldValue(e, 'assigned_to', L)],
    ['Latest remark', e.remarks ?? ''],
  ]
  autoTable(doc, { startY: y, body: rows, theme: 'grid', styles: { fontSize: 9, cellPadding: 2 }, columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold', fillColor: [246, 247, 249] } } })
  doc.save(`${e.ref_no}-summary.pdf`)
}

export function coveringLetterPdf(e: Execution, L: Lookups) {
  const doc = new jsPDF()
  let y = header(doc, L.settings) + 4
  const branch = L.branchById[e.branch_id ?? '']
  const bank = L.bankById[e.bank_id ?? '']
  doc.setFont('helvetica', 'normal').setFontSize(10)
  doc.text(`Date: ${fmtDate(today())}`, 14, y); doc.text(`Ref: ${e.ref_no}`, 150, y)
  y += 10
  const to = ['To,', branch?.officer_name || e.bank_officer || 'The Branch Manager', bank?.name ?? '', branch ? `${branch.name}${branch.city ? ', ' + branch.city : ''}` : '', branch?.address ?? ''].filter(Boolean)
  doc.text(to, 14, y); y += to.length * 5 + 6
  doc.setFont('helvetica', 'bold')
  const subj = `Sub: Submission of registered ${fieldValue(e, 'deed_type', L) || 'mortgage deed'} — ${e.borrower_name ?? ownerNames(e)} (Loan A/c ${e.loan_account_no || e.bank_case_no || '—'})`
  const subjLines = doc.splitTextToSize(subj, 180); doc.text(subjLines, 14, y); y += subjLines.length * 5 + 5
  doc.setFont('helvetica', 'normal')
  const body = `Dear Sir/Madam,\n\nWith reference to the above, we are pleased to inform you that the ${fieldValue(e, 'deed_type', L) || 'mortgage deed'} in respect of the property of ${ownerNames(e) || e.borrower_name || '—'} has been executed and registered at ${fieldValue(e, 'sro', L) || 'the Sub-Registrar office'} on ${fmtDate(e.registration_date || e.execution_date) || '—'} vide Document No. ${e.document_no || '—'}, Book No. ${e.book_no || '—'}, Volume ${e.volume_no || '—'}, Pages ${fieldValue(e, 'pages', L) || '—'}.\n\nWe enclose herewith the registered document / certified copy for your records. Kindly acknowledge receipt.\n\nThanking you,`
  const lines = doc.splitTextToSize(body, 180); doc.text(lines, 14, y); y += lines.length * 5 + 16
  doc.text(['Yours faithfully,', '', L.settings?.firm_name ?? ''], 14, y)
  doc.text(['Encl: As above'], 14, y + 24)
  doc.save(`${e.ref_no}-covering-letter.pdf`)
}

export function tablePdf(title: string, columns: string[], rows: (string | number)[][], L: Lookups, landscape = true) {
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait' })
  const y = header(doc, L.settings)
  doc.setFont('helvetica', 'bold').setFontSize(11).text(title, 14, y)
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(120).text(`Generated ${fmtDate(today())}`, 14, y + 4)
  doc.setTextColor(0)
  autoTable(doc, { startY: y + 7, head: [columns], body: rows, styles: { fontSize: 7.5, cellPadding: 1.5 }, headStyles: { fillColor: [15, 23, 42] } })
  doc.save(`${title.replace(/[^\w-]+/g, '-')}.pdf`)
}

export function misPdf(title: string, list: Execution[], keys: string[], L: Lookups, labels?: Record<string, string>) {
  tablePdf(title, keys.map((k) => labels?.[k] ?? labelOf(k)), list.map((e) => keys.map((k) => fieldValue(e, k, L))), L)
}
