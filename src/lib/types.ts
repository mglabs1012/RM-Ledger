export type Role = 'admin' | 'rm'
export type Status = 'scheduled' | 'in_progress' | 'executed' | 'on_hold' | 'completed' | 'delivered' | 'cancelled'
export type MasterKind = 'sro' | 'deed_type' | 'issue' | 'remark' | 'property_type' | 'area_unit' | 'version_reason'

export interface Profile {
  id: string
  full_name: string
  username: string
  phone: string | null
  role: Role
  active: boolean
  created_at: string
}

export interface MisColumn { key: string; label: string }

export interface Bank {
  id: string
  name: string
  short_code: string
  type: string
  default_fee: number | null
  checklist: string[]
  mis_columns: MisColumn[]
  import_mapping: Record<string, string>
  active: boolean
  sort: number
}

export interface Branch {
  id: string
  bank_id: string
  name: string
  city: string | null
  ifsc: string | null
  officer_name: string | null
  officer_phone: string | null
  officer_email: string | null
  address: string | null
  active: boolean
}

export interface Master {
  id: string
  kind: MasterKind
  group: string | null
  label: string
  active: boolean
  sort: number
}

export interface Owner { name: string; father_or_husband?: string; address?: string; mobile?: string; aadhaar_last4?: string }
export interface Witness { name?: string; father_name?: string; address?: string; mobile?: string }
export interface ChecklistItem { item: string; done: boolean; by?: string; at?: string }

export interface Execution {
  id: string
  ref_no: string
  bank_id: string | null
  branch_id: string | null
  bank_case_no: string | null
  loan_account_no: string | null
  application_no: string | null
  bank_officer: string | null
  assigned_date: string | null
  status: Status
  assigned_to: string | null
  created_by: string | null
  deed_type_id: string | null
  priority: 'low' | 'normal' | 'high' | 'urgent'
  borrower_name: string | null
  owners: Owner[]
  loan_amount: number | null
  property_type_id: string | null
  property_address: string | null
  plot_khasra_no: string | null
  area: number | null
  area_unit: string | null
  village_ward: string | null
  tehsil: string | null
  district: string | null
  sro_id: string | null
  execution_date: string | null
  appointment_time: string | null
  token_no: string | null
  document_no: string | null
  book_no: string | null
  volume_no: string | null
  page_from: string | null
  page_to: string | null
  registration_date: string | null
  stamp_duty: number | null
  registration_fee: number | null
  witness_1: Witness
  witness_2: Witness
  checklist: ChecklistItem[]
  issue_ids: string[]
  issue_note: string | null
  issue_open: boolean
  certified_copy_status: 'not_applied' | 'applied' | 'received'
  delivered_to_bank_date: string | null
  delivery_mode: 'hand' | 'courier' | 'email' | null
  courier_ref: string | null
  bank_ack_received: boolean
  remarks: string | null
  custom: Record<string, string>
  fees: Fees
  import_id: string | null
  acting_as: string | null
  created_at: string
  updated_at: string
  updated_by: string | null
  deleted_at: string | null
}

/** Government fee receipt of the registered deed (Rajasthan e-Panjiyan receipt lines). */
export interface Fees {
  stamp_duty?: number | null; surcharge?: number | null; registration_fee?: number | null
  scanning_fee?: number | null; copying_fee?: number | null; other_fee?: number | null; total?: number | null
  receipt_no?: string | null; receipt_date?: string | null; grn_no?: string | null
}
export const FEE_AMOUNTS = [
  ['stamp_duty', 'Stamp duty (मुद्रांक कर)'], ['surcharge', 'Surcharge on stamp duty'], ['registration_fee', 'Registration fee (पंजीयन शुल्क)'],
  ['scanning_fee', 'Scanning fee'], ['copying_fee', 'Copying / folio fee'], ['other_fee', 'Other charges'],
] as const
export const feeSum = (f?: Fees | null) => FEE_AMOUNTS.reduce((s, [k]) => s + Number(f?.[k] || 0), 0)
export const feeTotal = (f?: Fees | null) => Number(f?.total || 0) || feeSum(f)

export interface ExecEvent {
  id: number
  execution_id: string
  actor: string | null
  acting_as: string | null
  type: string
  message: string | null
  diff: Record<string, [unknown, unknown]> | null
  admin_only: boolean
  created_at: string
}

export interface DeedVersion {
  id: string
  execution_id: string
  version: number
  path: string
  file_name: string
  size: number | null
  reason: string | null
  uploaded_by: string | null
  acting_as: string | null
  uploaded_at: string
  is_current: boolean
}

export interface Billing {
  execution_id: string
  professional_fee: number
  expenses: Record<string, number>
  invoice_no: string | null
  invoice_date: string | null
  billed: boolean
  payment_received: boolean
  amount_received: number | null
  payment_date: string | null
  payment_ref: string | null
}

export interface Settings {
  id: 1
  firm_name: string
  firm_address: string
  firm_phone: string
  firm_email: string
  overdue_days: number
  autofill_enabled: boolean
}

export const STATUSES: { key: Status; label: string; cls: string }[] = [
  { key: 'scheduled', label: 'Scheduled', cls: 'bg-slate-100 text-slate-700' },
  { key: 'in_progress', label: 'In progress', cls: 'bg-blue-100 text-blue-700' },
  { key: 'executed', label: 'Executed', cls: 'bg-indigo-100 text-indigo-700' },
  { key: 'on_hold', label: 'On hold', cls: 'bg-red-100 text-red-700' },
  { key: 'completed', label: 'Completed', cls: 'bg-emerald-100 text-emerald-700' },
  { key: 'delivered', label: 'Delivered', cls: 'bg-teal-100 text-teal-800' },
  { key: 'cancelled', label: 'Cancelled', cls: 'bg-zinc-200 text-zinc-500 line-through' },
]
export const statusMeta = (s: Status) => STATUSES.find((x) => x.key === s) ?? STATUSES[0]

export const MASTER_KINDS: { key: MasterKind; label: string }[] = [
  { key: 'issue', label: 'Hold reasons' },
  { key: 'remark', label: 'Ready remarks' },
  { key: 'sro', label: 'SRO offices' },
  { key: 'deed_type', label: 'Deed types' },
  { key: 'property_type', label: 'Property types' },
  { key: 'area_unit', label: 'Area units' },
  { key: 'version_reason', label: 'Deed version reasons' },
]

/** Fields that can be shown in a bank's MIS / mapped from an import sheet. */
export const FIELD_LABELS: Record<string, string> = {
  ref_no: 'Our Ref',
  bank: 'Bank',
  branch: 'Branch',
  bank_case_no: 'Bank case no',
  loan_account_no: 'Loan A/c no',
  application_no: 'Application no',
  bank_officer: 'Bank officer',
  assigned_date: 'Assigned date',
  status: 'Status',
  assigned_to: 'Employee',
  deed_type: 'Deed type',
  borrower_name: 'Borrower',
  owners: 'Owner(s)',
  owner_mobile: 'Owner mobile',
  loan_amount: 'Loan amount',
  property_type: 'Property type',
  property_address: 'Property address',
  plot_khasra_no: 'Plot / Khasra no',
  area: 'Area',
  area_unit: 'Area unit',
  village_ward: 'Village / Ward',
  tehsil: 'Tehsil',
  district: 'District',
  sro: 'SRO',
  execution_date: 'Execution date',
  token_no: 'Token no',
  document_no: 'Document no',
  book_no: 'Book no',
  volume_no: 'Volume no',
  pages: 'Pages',
  registration_date: 'Registration date',
  stamp_duty: 'Stamp duty',
  registration_fee: 'Registration fee',
  witnesses: 'Witnesses',
  issues: 'Issues',
  certified_copy_status: 'Certified copy',
  delivered_to_bank_date: 'Delivered on',
  courier_ref: 'Courier ref',
  remarks: 'Remarks',
  updated_at: 'Last updated',
}

/** Fields an import sheet column can be mapped to. */
export const IMPORT_FIELDS = [
  'bank_case_no', 'loan_account_no', 'application_no', 'branch', 'bank_officer', 'assigned_date',
  'borrower_name', 'owners', 'owner_mobile', 'loan_amount', 'property_address', 'plot_khasra_no',
  'area', 'area_unit', 'village_ward', 'tehsil', 'district', 'sro', 'execution_date', 'deed_type',
  'property_type', 'remarks',
] as const

/** Used when a bank has no checklist of its own. */
export const DEFAULT_CHECKLIST = [
  'Sanction letter',
  'Original title documents',
  'Owner ID and address proof',
  'Draft deed approved by the bank',
  'Stamp duty / e-stamp paid',
  'SRO appointment booked',
]

/** Statuses after which the post-execution fields (final deed, billing) appear. */
export const POST_EXECUTION: Status[] = ['executed', 'completed', 'delivered']
