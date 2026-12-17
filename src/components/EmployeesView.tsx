import React, { useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Edit3,
  Eye,
  KeyRound,
  MessageCircle,
  Plus,
  Printer,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useMediaUrl } from '../services/mediaStore';
import type {
  AppState,
  Employee,
  EmployeeRole,
  PayModality,
  PaymentMethod,
  PayrollPayment,
  PayrollPaymentType,
  StaffSystemRole,
  TransferVerificationStatus,
} from '../types/domain';
import {
  appendAuditLog,
  applyPayrollPaymentToState,
  computePayrollMetrics,
  deletePayrollPaymentFromState,
  formatDateShort,
  formatUSD,
  resolveBusinessBankNames,
  round2,
  updatePayrollPaymentInState,
} from '../utils/accounting';
import { hashPinSha256 } from '../utils/crypto';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { ImagePickerField } from './ImagePickerField';
import type { LightboxPayload } from './MediaLightboxModal';
import { useUiFeedback } from './ToastContext';

interface EmployeesViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
}

const ROLES: EmployeeRole[] = [
  'Mesero',
  'Bartender',
  'Cocina',
  'Cajero',
  'Administrador',
  'Limpieza',
  'Otro',
];

const SYSTEM_ROLES: StaffSystemRole[] = ['Mesero', 'Cajero', 'Administrador'];

const PAY_MODALITIES: Array<{ id: PayModality; label: string }> = [
  { id: 'dia', label: 'Por día / turno' },
  { id: 'semanal', label: 'Semanal' },
  { id: 'quincenal', label: 'Quincenal' },
  { id: 'mensual', label: 'Mensual' },
  { id: 'hora', label: 'Por hora' },
];

const PAYMENT_TYPES: Array<{ id: PayrollPaymentType; label: string }> = [
  { id: 'sueldo', label: 'Sueldo / Quincena' },
  { id: 'turno', label: 'Turno / Día trabajado' },
  { id: 'bono', label: 'Bono / Comisión' },
  { id: 'horas_extra', label: 'Horas extra' },
  { id: 'anticipo', label: 'Anticipo / Adelanto' },
  { id: 'descuento', label: 'Descuento' },
  { id: 'liquidacion', label: 'Liquidación final' },
];

function EmployeeAvatar({
  mediaId,
  imageUrl,
  name,
}: {
  mediaId?: string;
  imageUrl?: string;
  name: string;
}) {
  const src = useMediaUrl(mediaId, imageUrl);
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className="w-11 h-11 rounded-md object-cover border border-[#E7E5E4] dark:border-[#27272A] shrink-0 bg-[#FAFAFA] dark:bg-[#0C0C0E]"
      />
    );
  }
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <div className="w-11 h-11 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-[#9A3412] dark:text-[#D97706] flex items-center justify-center font-semibold text-xs shrink-0">
      {initials || 'EM'}
    </div>
  );
}

export function EmployeesView({
  state,
  onUpdateState,
  onOpenLightbox,
}: EmployeesViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [subTab, setSubTab] = useState<'directorio' | 'pagos'>('directorio');

  const businessBanks = useMemo(
    () => resolveBusinessBankNames(state),
    [state.config.bankAccounts],
  );

  const employees = state.employees || [];
  const payments = state.payrollPayments || [];
  const metrics = computePayrollMetrics(state);

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [eFullName, setEFullName] = useState('');
  const [eIdNumber, setEIdNumber] = useState('');
  const [eRole, setERole] = useState<EmployeeRole>('Mesero');
  const [eSystemRole, setESystemRole] = useState<StaffSystemRole>('Mesero');
  const [eQuickPin, setEQuickPin] = useState('');
  const [eClearPin, setEClearPin] = useState(false);
  const [ePhone, setEPhone] = useState('');
  const [eStartDate, setEStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eStatus, setEStatus] = useState<'activo' | 'inactivo'>('activo');
  const [eModality, setEModality] = useState<PayModality>('mensual');
  const [eBaseRate, setEBaseRate] = useState('');
  const [eBankName, setEBankName] = useState('');
  const [eAccountType, setEAccountType] = useState('Ahorros');
  const [eAccountNum, setEAccountNum] = useState('');
  const [eNotes, setENotes] = useState('');
  const [eMediaId, setEMediaId] = useState<string | undefined>(undefined);
  const [eImageUrl, setEImageUrl] = useState<string | undefined>(undefined);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [editingPay, setEditingPay] = useState<PayrollPayment | null>(null);
  const [pEmpId, setPEmpId] = useState('');
  const [pType, setPType] = useState<PayrollPaymentType>('sueldo');
  const [pConcept, setPConcept] = useState('');
  const [pPeriod, setPPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [pUnits, setPUnits] = useState('');
  const [pAmount, setPAmount] = useState('');
  const [pDate, setPDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [pMethod, setPMethod] = useState<PaymentMethod>('efectivo');
  const [pDeductCash, setPDeductCash] = useState(true);
  const [pSettleAdvances, setPSettleAdvances] = useState(true);
  const [pBank, setPBank] = useState(businessBanks[0] || 'Banco Pichincha');
  const [pRef, setPRef] = useState('');
  const [pMediaId, setPMediaId] = useState<string | undefined>(undefined);
  const [pTrStatus, setPTrStatus] = useState<TransferVerificationStatus>('verificado');
  const [pNotes, setPNotes] = useState('');

  const [filterEmpId, setFilterEmpId] = useState('all');
  const [filterType, setFilterType] = useState<'all' | PayrollPaymentType>('all');
  const [paySearch, setPaySearch] = useState('');
  const [slipPayment, setSlipPayment] = useState<PayrollPayment | null>(null);

  const openNewEmployee = () => {
    setEditingEmp(null);
    setEFullName('');
    setEIdNumber('');
    setERole('Mesero');
    setESystemRole('Mesero');
    setEQuickPin('');
    setEClearPin(false);
    setEPhone('');
    setEStartDate(new Date().toISOString().slice(0, 10));
    setEStatus('activo');
    setEModality('mensual');
    setEBaseRate('');
    setEBankName('');
    setEAccountType('Ahorros');
    setEAccountNum('');
    setENotes('');
    setEMediaId(undefined);
    setEImageUrl(undefined);
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: Employee) => {
    setEditingEmp(emp);
    setEFullName(emp.fullName);
    setEIdNumber(emp.idNumber);
    setERole(emp.role);
    setESystemRole(
      emp.systemRole ||
        (emp.role === 'Administrador'
          ? 'Administrador'
          : emp.role === 'Cajero'
            ? 'Cajero'
            : 'Mesero'),
    );
    setEQuickPin('');
    setEClearPin(false);
    setEPhone(emp.phone);
    setEStartDate(emp.startDate);
    setEStatus(emp.status);
    setEModality(emp.payModality);
    setEBaseRate(String(emp.baseRate));
    setEBankName(emp.bankName || '');
    setEAccountType(emp.accountType || 'Ahorros');
    setEAccountNum(emp.accountNumber || '');
    setENotes(emp.notes || '');
    setEMediaId(emp.mediaId);
    setEImageUrl(emp.imageUrl);
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eFullName.trim()) return;

    if (eQuickPin.trim() && !/^\d{4}$/.test(eQuickPin.trim())) {
      showToast('El PIN rápido del empleado debe tener exactamente 4 dígitos', 'warning');
      return;
    }

    let nextPinHash = eClearPin ? undefined : editingEmp?.quickPinHash;
    if (eQuickPin.trim()) {
      nextPinHash = await hashPinSha256(eQuickPin.trim());
    }

    const payload: Employee = {
      id: editingEmp ? editingEmp.id : `emp_${Date.now()}`,
      fullName: eFullName.trim(),
      idNumber: eIdNumber.trim(),
      role: eRole,
      systemRole: eSystemRole,
      quickPinHash: nextPinHash,
      phone: ePhone.trim(),
      startDate: eStartDate,
      status: eStatus,
      payModality: eModality,
      baseRate: round2(Math.max(0, Number(eBaseRate) || 0)),
      bankName: eBankName.trim(),
      accountType: eAccountType,
      accountNumber: eAccountNum.trim(),
      mediaId: eMediaId,
      imageUrl: eImageUrl,
      notes: eNotes.trim(),
    };

    onUpdateState((prev) => {
      const exists = (prev.employees || []).some((x) => x.id === payload.id);
      const nextList = exists
        ? (prev.employees || []).map((x) => (x.id === payload.id ? payload : x))
        : [payload, ...(prev.employees || [])];
      return appendAuditLog(
        { ...prev, employees: nextList },
        {
          action: exists ? 'editar' : 'crear',
          entity: 'Empleado',
          detail: `${exists ? 'Actualizado' : 'Registrado'} "${payload.fullName}" (${payload.role})`,
        },
      );
    });
    showToast(editingEmp ? 'Empleado actualizado' : 'Empleado registrado', 'success');
    setEmpModalOpen(false);
  };

  const handleDeleteEmployee = async (emp: Employee) => {
    const ok = await confirm({
      title: `Eliminar empleado "${emp.fullName}"`,
      message:
        'Se eliminará de la ficha de personal. Los pagos ya registrados en el historial contable se conservarán.',
      confirmLabel: 'Eliminar empleado',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          employees: (prev.employees || []).filter((x) => x.id !== emp.id),
        },
        {
          action: 'eliminar',
          entity: 'Empleado',
          detail: `Eliminado empleado "${emp.fullName}"`,
        },
      ),
    );
    showToast(`Empleado "${emp.fullName}" eliminado`, 'info');
  };

  const openNewPayment = (preselectedEmployee?: Employee) => {
    const emp = preselectedEmployee || employees[0];
    setEditingPay(null);
    setPEmpId(emp?.id || '');
    setPType('sueldo');
    setPConcept(emp ? `Pago ${emp.payModality} · ${emp.role}` : 'Pago de nómina');
    setPPeriod(new Date().toISOString().slice(0, 7));
    setPUnits('1');
    setPAmount(emp && emp.baseRate > 0 ? String(emp.baseRate) : '');
    setPDate(new Date().toISOString().slice(0, 10));
    setPMethod('efectivo');
    setPDeductCash(true);
    setPSettleAdvances(true);
    setPBank(businessBanks[0] || 'Banco Pichincha');
    setPRef('');
    setPMediaId(undefined);
    setPTrStatus('verificado');
    setPNotes('');
    setPayModalOpen(true);
  };

  const openEditPayment = (pay: PayrollPayment) => {
    setEditingPay(pay);
    setPEmpId(pay.employeeId);
    setPType(pay.type);
    setPConcept(pay.concept);
    setPPeriod(pay.periodLabel);
    setPUnits(String(pay.unitsWorked || 1));
    setPAmount(String(pay.amount));
    setPDate(pay.date);
    setPMethod(pay.method);
    setPDeductCash(pay.deductFromCashDrawer);
    setPSettleAdvances(Boolean(pay.autoDeductFromNextPay));
    setPBank(pay.bankName || businessBanks[0] || 'Banco Pichincha');
    setPRef(pay.transferRef || '');
    setPMediaId(pay.transferMediaId);
    setPTrStatus(pay.transferStatus || 'verificado');
    setPNotes(pay.notes || '');
    setPayModalOpen(true);
  };

  const selectedPayEmployee = employees.find((e) => e.id === pEmpId);
  const employeePendingAdvances = useMemo(
    () =>
      payments.filter(
        (p) => p.employeeId === pEmpId && p.type === 'anticipo' && !p.advanceSettled,
      ),
    [payments, pEmpId],
  );
  const pendingAdvanceTotalForSelected = round2(
    employeePendingAdvances.reduce((acc, p) => acc + p.amount, 0),
  );

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === pEmpId);
    const grossAmt = round2(Math.max(0, Number(pAmount) || 0));
    if (!emp || grossAmt <= 0) {
      showToast('Selecciona un empleado y un monto mayor a $0.00', 'warning');
      return;
    }

    const shouldSettleAdvances =
      !editingPay &&
      pSettleAdvances &&
      (pType === 'sueldo' || pType === 'liquidacion') &&
      pendingAdvanceTotalForSelected > 0;

    const netAmt = shouldSettleAdvances
      ? round2(Math.max(0, grossAmt - pendingAdvanceTotalForSelected))
      : grossAmt;

    const settleIds = shouldSettleAdvances ? employeePendingAdvances.map((a) => a.id) : [];

    const payload: PayrollPayment = {
      id: editingPay ? editingPay.id : `pay_${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      type: pType,
      concept: pConcept.trim() || PAYMENT_TYPES.find((t) => t.id === pType)?.label || 'Pago',
      periodLabel: pPeriod.trim(),
      unitsWorked: Number(pUnits) || 1,
      amount: netAmt,
      date: pDate,
      method: pMethod,
      deductFromCashDrawer: pMethod === 'efectivo' ? pDeductCash : false,
      autoDeductFromNextPay: shouldSettleAdvances,
      advanceSettled: pType === 'anticipo' ? editingPay?.advanceSettled || false : undefined,
      bankName: pMethod === 'transferencia' ? pBank : undefined,
      transferRef: pMethod === 'transferencia' ? pRef.trim() : undefined,
      transferMediaId: pMethod === 'transferencia' ? pMediaId : undefined,
      transferStatus: pMethod === 'transferencia' ? pTrStatus : undefined,
      notes: shouldSettleAdvances
        ? `${pNotes.trim() ? `${pNotes.trim()} · ` : ''}Descontados adelantos: ${formatUSD(pendingAdvanceTotalForSelected)} (Bruto ${formatUSD(grossAmt)})`
        : pNotes.trim(),
      createdAt: editingPay ? editingPay.createdAt : `${pDate}T12:00:00.000Z`,
    };

    onUpdateState((prev) =>
      editingPay
        ? updatePayrollPaymentInState(prev, editingPay.id, payload)
        : applyPayrollPaymentToState(prev, payload, settleIds),
    );
    showToast(
      editingPay
        ? 'Pago de nómina actualizado'
        : `Pago registrado a ${emp.fullName} (${formatUSD(netAmt)})`,
      'success',
    );
    setPayModalOpen(false);
  };

  const handleDeletePayment = async (pay: PayrollPayment) => {
    const ok = await confirm({
      title: `Eliminar pago de ${pay.employeeName}`,
      message: `Se eliminará el registro de ${formatUSD(pay.amount)} y se revertirá su salida de caja/banco si corresponde.`,
      confirmLabel: 'Eliminar pago',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => deletePayrollPaymentFromState(prev, pay.id));
    showToast('Pago eliminado', 'info');
  };

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (filterEmpId !== 'all' && p.employeeId !== filterEmpId) return false;
      if (filterType !== 'all' && p.type !== filterType) return false;
      if (!q) return true;
      return (
        p.employeeName.toLowerCase().includes(q) ||
        p.concept.toLowerCase().includes(q) ||
        (p.transferRef || '').toLowerCase().includes(q)
      );
    });
  }, [payments, filterEmpId, filterType, paySearch]);

  const buildWhatsAppLink = (phone: string) => {
    const clean = phone.replace(/\D/g, '');
    if (!clean) return null;
    const intl = clean.startsWith('0') && clean.length === 10 ? `593${clean.slice(1)}` : clean;
    return `https://wa.me/${intl}`;
  };

  const paymentColumns: TableColumn<PayrollPayment>[] = [
    {
      key: 'date',
      header: 'Fecha',
      sortValue: (p) => p.date,
      render: (pay) => (
        <span className="font-mono text-[#71717A] dark:text-[#A1A1AA] whitespace-nowrap">
          {pay.date}
        </span>
      ),
    },
    {
      key: 'employee',
      header: 'Empleado / Concepto',
      sortValue: (p) => p.employeeName,
      render: (pay) => (
        <div>
          <p className="font-medium text-[#18181B] dark:text-[#FAFAFA]">{pay.employeeName}</p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            {pay.concept} · {pay.periodLabel}
            {pay.notes ? ` · ${pay.notes}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Tipo',
      render: (pay) => (
        <div className="text-xs">
          <span className="capitalize font-medium text-[#18181B] dark:text-[#FAFAFA]">
            {pay.type.replace('_', ' ')}
          </span>
          {pay.type === 'anticipo' && (
            <span
              className={`ml-1.5 text-[11px] font-medium ${
                pay.advanceSettled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-[#9A3412] dark:text-[#D97706]'
              }`}
            >
              {pay.advanceSettled ? '· Descontado' : '· Pendiente'}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Método / Banco',
      render: (pay) => (
        <div>
          <p className="capitalize font-medium">
            {pay.method}
            {pay.method === 'efectivo' && pay.deductFromCashDrawer ? ' (Caja)' : ''}
          </p>
          {pay.method === 'transferencia' && (
            <p className="text-[11px] text-[#71717A] font-mono">
              {pay.bankName} {pay.transferRef ? `· ${pay.transferRef}` : ''}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Monto',
      align: 'right',
      sortValue: (p) => p.amount,
      render: (pay) => (
        <span className="font-mono tabular-nums font-semibold text-[#18181B] dark:text-[#FAFAFA]">
          {formatUSD(pay.amount)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (pay) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {pay.transferMediaId && (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox({
                  title: `Comprobante nómina · ${pay.employeeName}`,
                  subtitle: `${pay.bankName || 'Banco'} · ${formatUSD(pay.amount)}`,
                  mediaId: pay.transferMediaId,
                })
              }
              aria-label="Ver comprobante de transferencia"
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-sky-700 dark:text-sky-400 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setSlipPayment(pay)}
            aria-label="Imprimir rol o comprobante"
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openEditPayment(pay)}
            aria-label="Editar pago"
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDeletePayment(pay)}
            aria-label="Eliminar pago"
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
            Empleados y Nómina
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Personal del bar, roles y PIN rápido, adelantos descontables y pagos con comprobante
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewEmployee}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo Empleado</span>
          </button>
          <button
            type="button"
            disabled={employees.length === 0}
            onClick={() => openNewPayment()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Registrar Pago / Adelanto</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Empleados Activos</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
            {metrics.activeEmployeesCount}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            Total registrados: {employees.length}
          </p>
        </div>
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Nómina Pagada (Este Mes)</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#9A3412] dark:text-[#D97706]">
            {formatUSD(metrics.monthlyPayrollTotal)}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            Incluida en el cálculo de ganancia neta
          </p>
        </div>
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Adelantos Pendientes</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-sky-700 dark:text-sky-400">
            {formatUSD(metrics.pendingAdvancesTotal)}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            Se descuentan al pagar sueldo o liquidación
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-md">
        <button
          type="button"
          onClick={() => setSubTab('directorio')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded ${
            subTab === 'directorio'
              ? 'bg-[#9A3412] text-white'
              : 'text-[#52525B] dark:text-[#A1A1AA]'
          }`}
        >
          Directorio de Personal ({employees.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pagos')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded ${
            subTab === 'pagos'
              ? 'bg-[#9A3412] text-white'
              : 'text-[#52525B] dark:text-[#A1A1AA]'
          }`}
        >
          Pagos y Nómina ({payments.length})
        </button>
      </div>

      {subTab === 'directorio' &&
        (employees.length === 0 ? (
          <div className="bg-white dark:bg-[#141416] border border-dashed border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-10 text-center space-y-3">
            <Users className="w-8 h-8 text-[#71717A] mx-auto" />
            <p className="text-sm font-medium">Aún no has registrado empleados</p>
            <p className="text-xs text-[#71717A] max-w-md mx-auto">
              Registra a tu equipo (meseros, bartender, cocina, cajero) para controlar turnos, sueldos, adelantos y acceso por PIN rápido.
            </p>
            <button
              type="button"
              onClick={openNewEmployee}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar primer empleado</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {employees.map((emp) => {
              const pendingAdv = metrics.pendingAdvanceByEmployee[emp.id] || 0;
              const waUrl = buildWhatsAppLink(emp.phone);
              return (
                <div
                  key={emp.id}
                  className={`bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 flex flex-col justify-between gap-4 ${
                    emp.status === 'activo' ? '' : 'opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <EmployeeAvatar
                        mediaId={emp.mediaId}
                        imageUrl={emp.imageUrl}
                        name={emp.fullName}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-[#9A3412] dark:text-[#D97706]">
                            {emp.role}
                            {emp.quickPinHash ? ` · PIN (${emp.systemRole || 'Cajero'})` : ''}
                          </span>
                          <span
                            className={`font-medium ${
                              emp.status === 'activo'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[#71717A]'
                            }`}
                          >
                            {emp.status === 'activo' ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA] mt-0.5 truncate">
                          {emp.fullName}
                        </h3>
                        <p className="text-xs text-[#71717A] font-mono truncate">
                          ID: {emp.idNumber || '—'} · Tel: {emp.phone || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-xs">
                      <div>
                        <p className="text-[11px] text-[#71717A]">Tarifa ({emp.payModality})</p>
                        <p className="font-mono tabular-nums font-semibold">
                          {formatUSD(emp.baseRate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#71717A]">Adelanto pendiente</p>
                        <p
                          className={`font-mono tabular-nums font-semibold ${
                            pendingAdv > 0 ? 'text-sky-700 dark:text-sky-400' : 'text-[#71717A]'
                          }`}
                        >
                          {formatUSD(pendingAdv)}
                        </p>
                      </div>
                    </div>

                    {(emp.bankName || emp.accountNumber) && (
                      <p className="text-[11px] text-[#71717A] truncate">
                        Banco: {emp.bankName} ({emp.accountType}) · {emp.accountNumber}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E7E5E4] dark:border-[#27272A]">
                    <button
                      type="button"
                      onClick={() => openNewPayment(emp)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      <span>Pagar</span>
                    </button>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`WhatsApp a ${emp.fullName}`}
                        className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-emerald-700 dark:text-emerald-400 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditEmployee(emp)}
                      aria-label={`Editar ${emp.fullName}`}
                      className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEmployee(emp)}
                      aria-label={`Eliminar ${emp.fullName}`}
                      className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {subTab === 'pagos' && (
        <DataTableShell
          rows={filteredPayments}
          columns={paymentColumns}
          rowKey={(p) => p.id}
          searchQuery={paySearch}
          onSearchChange={setPaySearch}
          searchPlaceholder="Buscar por empleado, concepto o referencia..."
          defaultSort={{ key: 'date', dir: 'desc' }}
          emptyTitle="No hay pagos de nómina registrados"
          emptyDescription="Registra sueldos, turnos, bonos o adelantos descontables desde el botón superior."
          filterSlot={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterEmpId}
                onChange={(e) => setFilterEmpId(e.target.value)}
                aria-label="Filtrar pagos por empleado"
                className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
              >
                <option value="all">Todos los empleados</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'all' | PayrollPaymentType)}
                aria-label="Filtrar por tipo de pago"
                className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
              >
                <option value="all">Todos los tipos</option>
                {PAYMENT_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          }
        />
      )}

      {/* Employee Modal */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEmployee}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <h3 className="text-base font-semibold font-display">
                {editingEmp ? `Editar · ${editingEmp.fullName}` : 'Nuevo Empleado'}
              </h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ImagePickerField
              label="Foto de perfil (opcional)"
              kind="employee"
              mediaId={eMediaId}
              imageUrl={eImageUrl}
              onChange={(next) => {
                setEMediaId(next.mediaId);
                setEImageUrl(next.imageUrl);
              }}
              compact
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Nombre completo *</label>
                <input
                  type="text"
                  required
                  value={eFullName}
                  onChange={(e) => setEFullName(e.target.value)}
                  placeholder="Ej. María Fernanda López"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cédula / ID</label>
                <input
                  type="text"
                  value={eIdNumber}
                  onChange={(e) => setEIdNumber(e.target.value)}
                  placeholder="0999999999"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cargo</label>
                <select
                  value={eRole}
                  onChange={(e) => setERole(e.target.value as EmployeeRole)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Teléfono / WhatsApp</label>
                <input
                  type="text"
                  value={ePhone}
                  onChange={(e) => setEPhone(e.target.value)}
                  placeholder="0991234567"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Fecha de ingreso</label>
                <input
                  type="date"
                  value={eStartDate}
                  onChange={(e) => setEStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Modalidad de pago</label>
                <select
                  value={eModality}
                  onChange={(e) => setEModality(e.target.value as PayModality)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                >
                  {PAY_MODALITIES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tarifa / Sueldo base ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={eBaseRate}
                  onChange={(e) => setEBaseRate(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Estado</label>
                <select
                  value={eStatus}
                  onChange={(e) => setEStatus(e.target.value as 'activo' | 'inactivo')}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                >
                  <option value="activo">Activo</option>
                  <option value="inactivo">Inactivo</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Banco del empleado</label>
                <input
                  type="text"
                  value={eBankName}
                  onChange={(e) => setEBankName(e.target.value)}
                  placeholder="Ej. Banco Pichincha"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tipo de cuenta</label>
                <select
                  value={eAccountType}
                  onChange={(e) => setEAccountType(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                >
                  <option value="Ahorros">Ahorros</option>
                  <option value="Corriente">Corriente</option>
                  <option value="DeUna">DeUna / Celular</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">N° de cuenta</label>
                <input
                  type="text"
                  value={eAccountNum}
                  onChange={(e) => setEAccountNum(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm"
                />
              </div>

              {/* Staff Quick PIN & Role Section */}
              <div className="sm:col-span-2 p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#18181B] dark:text-[#FAFAFA]">
                  <KeyRound className="w-3.5 h-3.5 text-[#9A3412]" />
                  <span>Acceso por PIN rápido (opcional)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[#71717A] mb-1">
                      Rol en el sistema
                    </label>
                    <select
                      value={eSystemRole}
                      onChange={(e) => setESystemRole(e.target.value as StaffSystemRole)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs"
                    >
                      {SYSTEM_ROLES.map((sr) => (
                        <option key={sr} value={sr}>
                          {sr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#71717A] mb-1">
                      {editingEmp?.quickPinHash && !eClearPin
                        ? 'Nuevo PIN de 4 dígitos (vacío = mantener)'
                        : 'PIN rápido de 4 dígitos'}
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={eQuickPin}
                      onChange={(e) => {
                        setEClearPin(false);
                        setEQuickPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                      }}
                      placeholder={editingEmp?.quickPinHash && !eClearPin ? '••••' : 'Ej. 1234'}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                    />
                  </div>
                </div>
                {editingEmp?.quickPinHash && !eClearPin && (
                  <button
                    type="button"
                    onClick={() => {
                      setEClearPin(true);
                      setEQuickPin('');
                    }}
                    className="text-[11px] text-red-700 dark:text-red-400 underline"
                  >
                    Quitar PIN rápido de este empleado
                  </button>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Notas</label>
                <input
                  type="text"
                  value={eNotes}
                  onChange={(e) => setENotes(e.target.value)}
                  placeholder="Horario habitual, observaciones..."
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                {editingEmp ? 'Guardar Cambios' : 'Registrar Empleado'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payroll Payment Modal */}
      {payModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePayment}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <h3 className="text-base font-semibold font-display">
                {editingPay ? 'Editar Pago de Nómina' : 'Registrar Pago / Adelanto'}
              </h3>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Empleado *</label>
                <select
                  value={pEmpId}
                  onChange={(e) => {
                    const nextEmp = employees.find((x) => x.id === e.target.value);
                    setPEmpId(e.target.value);
                    if (nextEmp && !editingPay && nextEmp.baseRate > 0) {
                      setPAmount(String(nextEmp.baseRate));
                    }
                  }}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} ({e.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tipo de pago</label>
                <select
                  value={pType}
                  onChange={(e) => setPType(e.target.value as PayrollPaymentType)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                >
                  {PAYMENT_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Fecha</label>
                <input
                  type="date"
                  required
                  value={pDate}
                  onChange={(e) => setPDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Concepto</label>
                <input
                  type="text"
                  required
                  value={pConcept}
                  onChange={(e) => setPConcept(e.target.value)}
                  placeholder="Ej. Quincena / Turno fin de semana"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Período</label>
                <input
                  type="text"
                  value={pPeriod}
                  onChange={(e) => setPPeriod(e.target.value)}
                  placeholder="2026-12"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Monto bruto ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={pAmount}
                  onChange={(e) => setPAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Método de pago</label>
                <select
                  value={pMethod}
                  onChange={(e) => setPMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia bancaria</option>
                </select>
              </div>
            </div>

            {!editingPay &&
              (pType === 'sueldo' || pType === 'liquidacion') &&
              pendingAdvanceTotalForSelected > 0 && (
                <label className="flex items-start gap-2 p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pSettleAdvances}
                    onChange={(e) => setPSettleAdvances(e.target.checked)}
                    className="w-4 h-4 accent-[#9A3412] mt-0.5"
                  />
                  <div>
                    <p className="font-medium">
                      Descontar {formatUSD(pendingAdvanceTotalForSelected)} de adelantos pendientes
                    </p>
                    <p className="text-[11px] text-[#71717A]">
                      Neto a entregar: {formatUSD(Math.max(0, (Number(pAmount) || 0) - pendingAdvanceTotalForSelected))}
                    </p>
                  </div>
                </label>
              )}

            {pMethod === 'efectivo' ? (
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                <input
                  type="checkbox"
                  checked={pDeductCash}
                  onChange={(e) => setPDeductCash(e.target.checked)}
                  className="w-4 h-4 accent-[#9A3412]"
                />
                <span>Descontar este efectivo de la caja abierta actual</span>
              </label>
            ) : (
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Banco origen</label>
                    <select
                      value={pBank}
                      onChange={(e) => setPBank(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs"
                    >
                      {businessBanks.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                      {pBank && !businessBanks.includes(pBank) && (
                        <option value={pBank}>{pBank}</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">N° Comprobante / Ref</label>
                    <input
                      type="text"
                      value={pRef}
                      onChange={(e) => setPRef(e.target.value)}
                      placeholder="Ej. TRF-8841"
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                    />
                  </div>
                </div>
                <ImagePickerField
                  label="Captura de transferencia (opcional)"
                  kind="transfer"
                  mediaId={pMediaId}
                  onChange={(next) => setPMediaId(next.mediaId)}
                  compact
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">Notas (opcional)</label>
              <input
                type="text"
                value={pNotes}
                onChange={(e) => setPNotes(e.target.value)}
                placeholder="Detalle adicional"
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
              />
            </div>

            {selectedPayEmployee?.accountNumber && (
              <p className="text-[11px] text-[#71717A]">
                Cuenta del empleado: {selectedPayEmployee.bankName} · {selectedPayEmployee.accountType} · {selectedPayEmployee.accountNumber}
              </p>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Guardar Pago</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Payroll Slip Modal */}
      {slipPayment && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4">
            <div id="printable-receipt" className="space-y-3 text-xs p-2">
              <div className="text-center border-b border-dashed border-[#E7E5E4] pb-3">
                <p className="text-base font-semibold font-display">{state.config.businessName}</p>
                <p className="text-[#71717A]">Comprobante de Pago de Nómina</p>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Empleado:</span>
                  <span className="font-medium">{slipPayment.employeeName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Concepto:</span>
                  <span>{slipPayment.concept}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Período / Fecha:</span>
                  <span className="font-mono">
                    {slipPayment.periodLabel} · {formatDateShort(slipPayment.date)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Método:</span>
                  <span className="capitalize">
                    {slipPayment.method}
                    {slipPayment.bankName ? ` (${slipPayment.bankName})` : ''}
                  </span>
                </div>
                {slipPayment.transferRef && (
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">Referencia:</span>
                    <span className="font-mono">{slipPayment.transferRef}</span>
                  </div>
                )}
                {slipPayment.notes && (
                  <p className="text-[11px] text-[#71717A] pt-1">{slipPayment.notes}</p>
                )}
              </div>
              <div className="border-t border-dashed border-[#E7E5E4] pt-3 flex justify-between text-base font-semibold">
                <span>TOTAL ENTREGADO:</span>
                <span className="font-mono tabular-nums">{formatUSD(slipPayment.amount)}</span>
              </div>
              <div className="pt-8 text-center text-[11px] text-[#71717A]">
                <div className="border-t border-[#71717A] w-44 mx-auto pt-1">
                  Firma Recibí Conforme
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSlipPayment(null)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 rounded-md bg-[#9A3412] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
