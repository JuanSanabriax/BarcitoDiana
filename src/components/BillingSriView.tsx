import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  FileUp,
  Landmark,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { downloadTextFile } from '../services/storage';
import type {
  AppState,
  InvoiceStatus,
  Sale,
  SriDeclaration,
  SriDeclarationStatus,
  SriEnvironment,
  UploadedInvoice,
  UploadedInvoiceDirection,
} from '../types/domain';
import {
  appendAuditLog,
  buildCsvContent,
  buildSriAtsXml,
  computeMonthlySriSummary,
  formatDateTime,
  formatUSD,
  parseSriXmlInvoice,
  round2,
} from '../utils/accounting';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { useUiFeedback } from './ToastContext';

interface BillingSriViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenReceipt: (sale: Sale, initialTab?: 'ticket' | 'ride' | 'xml') => void;
}

const MAX_INLINE_DATAURL_BYTES = 180_000;

async function compressImageDataUrl(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxWidth = 800;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(undefined);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.65);
          resolve(compressed.length <= MAX_INLINE_DATAURL_BYTES ? compressed : undefined);
        } catch {
          resolve(undefined);
        }
      };
      img.onerror = () => resolve(undefined);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

const INPUT_CLASS =
  'w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs text-[#18181B] dark:text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-[#9A3412]';

export function BillingSriView({
  state,
  onUpdateState,
  onOpenReceipt,
}: BillingSriViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [subTab, setSubTab] = useState<'comprobantes' | 'declarar' | 'config'>('comprobantes');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [salesSearch, setSalesSearch] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  // Tax config form states — defaultTaxRate starts blank unless configured by owner
  const [businessName, setBusinessName] = useState(state.config.businessName);
  const [legalName, setLegalName] = useState(state.config.legalName);
  const [ruc, setRuc] = useState(state.config.ruc);
  const [mainAddress, setMainAddress] = useState(state.config.mainAddress);
  const [branchAddress, setBranchAddress] = useState(state.config.branchAddress);
  const [estCode, setEstCode] = useState(state.config.establishmentCode);
  const [ptoCode, setPtoCode] = useState(state.config.emissionPointCode);
  const [nextSeq, setNextSeq] = useState(String(state.config.nextSequential));
  const [sriEnv, setSriEnv] = useState<SriEnvironment>(state.config.sriEnvironment);
  const [defaultTaxRatePct, setDefaultTaxRatePct] = useState(
    state.config.defaultTaxRate !== null
      ? String(round2(state.config.defaultTaxRate * 100))
      : '',
  );

  // Upload / Edit invoice states
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [invDirection, setInvDirection] = useState<UploadedInvoiceDirection>('compra');
  const [invDate, setInvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [invRuc, setInvRuc] = useState('');
  const [invName, setInvName] = useState('');
  const [invNumber, setInvNumber] = useState('');
  const [invAccessKey, setInvAccessKey] = useState('');
  const [invAuthNumber, setInvAuthNumber] = useState('');
  const [invSubtotal0, setInvSubtotal0] = useState('');
  const [invSubtotalTaxed, setInvSubtotalTaxed] = useState('');
  const [invTaxRatePct, setInvTaxRatePct] = useState(
    state.config.defaultTaxRate !== null
      ? String(round2(state.config.defaultTaxRate * 100))
      : '',
  );
  const [invTaxAmount, setInvTaxAmount] = useState('');
  const [invTotal, setInvTotal] = useState('');
  const [invSustento, setInvSustento] = useState('Inventario / Mercadería');
  const [invNotes, setInvNotes] = useState('');
  const [invFileName, setInvFileName] = useState('');
  const [invFileMime, setInvFileMime] = useState('');
  const [invFileSize, setInvFileSize] = useState(0);
  const [invFileDataUrl, setInvFileDataUrl] = useState<string | undefined>(undefined);
  const [invXmlContent, setInvXmlContent] = useState<string | undefined>(undefined);
  const [uploadNotice, setUploadNotice] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState<UploadedInvoice | null>(null);

  // Monthly SRI declaration states
  const [declPeriod, setDeclPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [invFilterDir, setInvFilterDir] = useState<'all' | UploadedInvoiceDirection>('all');
  const [invSearch, setInvSearch] = useState('');
  const [prevCreditInput, setPrevCreditInput] = useState('');
  const [withholdingInput, setWithholdingInput] = useState('');
  const [declReceiptNumber, setDeclReceiptNumber] = useState('');
  const [declStatus, setDeclStatus] = useState<SriDeclarationStatus>('declarado');
  const [declNotes, setDeclNotes] = useState('');
  const [declMsg, setDeclMsg] = useState('');

  const monthlySummary = useMemo(
    () =>
      computeMonthlySriSummary(
        state,
        declPeriod,
        Number(prevCreditInput) || 0,
        Number(withholdingInput) || 0,
      ),
    [state, declPeriod, prevCreditInput, withholdingInput],
  );

  const filteredPeriodInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return state.uploadedInvoices.filter((inv) => {
      const matchesPeriod = !declPeriod || inv.issueDate.slice(0, 7) === declPeriod;
      const matchesDir = invFilterDir === 'all' || inv.direction === invFilterDir;
      if (!matchesPeriod || !matchesDir) return false;
      if (!q) return true;
      return (
        inv.issuerName.toLowerCase().includes(q) ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.issuerRuc.toLowerCase().includes(q)
      );
    });
  }, [state.uploadedInvoices, declPeriod, invFilterDir, invSearch]);

  const filteredSales = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return state.sales.filter((s) => {
      if (statusFilter !== 'all' && s.invoiceStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.invoiceSequential.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.customerIdNumber.toLowerCase().includes(q) ||
        s.accessKey.toLowerCase().includes(q)
      );
    });
  }, [state.sales, statusFilter, salesSearch]);

  const handleSaveTaxConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTax = defaultTaxRatePct.trim();
    const parsedTaxRate =
      trimmedTax === ''
        ? null
        : round2(Math.max(0, Math.min(100, Number(trimmedTax) || 0)) / 100);

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          config: {
            ...prev.config,
            businessName: businessName.trim() || prev.config.businessName || 'Barcito de Diana',
            legalName: legalName.trim(),
            ruc: ruc.trim(),
            mainAddress: mainAddress.trim(),
            branchAddress: branchAddress.trim(),
            establishmentCode: (estCode || '001').padStart(3, '0').slice(0, 3),
            emissionPointCode: (ptoCode || '001').padStart(3, '0').slice(0, 3),
            nextSequential: Math.max(1, Number(nextSeq) || 1),
            sriEnvironment: sriEnv,
            defaultTaxRate: parsedTaxRate,
            updatedAt: new Date().toISOString(),
          },
        },
        {
          action: 'editar',
          entity: 'Configuración SRI',
          detail: `RUC ${ruc.trim() || 'S/N'} · IVA ${parsedTaxRate !== null ? `${round2(parsedTaxRate * 100)}%` : 'Sin definir'}`,
        },
      ),
    );
    setSavedMsg('Configuración tributaria e IVA guardados correctamente.');
    showToast('Configuración tributaria guardada');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const handleUpdateInvoiceStatus = (saleId: string, status: InvoiceStatus) => {
    onUpdateState((prev) => ({
      ...prev,
      sales: prev.sales.map((s) =>
        s.id === saleId ? { ...s, invoiceStatus: status } : s,
      ),
    }));
  };

  const recomputeAmountsFromBases = (sub0Str: string, subTaxStr: string, pctStr: string) => {
    const s0 = Math.max(0, Number(sub0Str) || 0);
    const st = Math.max(0, Number(subTaxStr) || 0);
    const pct = Math.max(0, Number(pctStr) || 0);
    const tax = round2(st * (pct / 100));
    const tot = round2(s0 + st + tax);
    setInvTaxAmount(st > 0 || tax > 0 ? tax.toFixed(2) : '');
    setInvTotal(tot > 0 ? tot.toFixed(2) : '');
  };

  const handleInvoiceFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setInvFileName(file.name);
    setInvFileMime(file.type || 'application/octet-stream');
    setInvFileSize(file.size);
    setInvFileDataUrl(undefined);
    setInvXmlContent(undefined);
    setUploadNotice('');

    const isXml =
      file.name.toLowerCase().endsWith('.xml') ||
      file.type === 'text/xml' ||
      file.type === 'application/xml';

    if (isXml) {
      const text = await file.text();
      const parsed = parseSriXmlInvoice(text, state.config.ruc);
      setInvXmlContent(text.slice(0, 120_000));
      if (parsed.isValidSriXml) {
        setInvDirection(parsed.docType);
        if (parsed.issuerRuc) setInvRuc(parsed.issuerRuc);
        if (parsed.issuerName) setInvName(parsed.issuerName);
        if (parsed.invoiceNumber) setInvNumber(parsed.invoiceNumber);
        if (parsed.accessKey) setInvAccessKey(parsed.accessKey);
        if (parsed.authorizationNumber) setInvAuthNumber(parsed.authorizationNumber);
        if (parsed.issueDate) {
          setInvDate(parsed.issueDate);
          setDeclPeriod(parsed.issueDate.slice(0, 7));
        }
        setInvSubtotal0(parsed.subtotal0 > 0 ? parsed.subtotal0.toFixed(2) : '');
        setInvSubtotalTaxed(parsed.subtotalTaxed > 0 ? parsed.subtotalTaxed.toFixed(2) : '');
        if (parsed.taxRate > 0) {
          setInvTaxRatePct(String(round2(parsed.taxRate * 100)));
        }
        setInvTaxAmount(parsed.taxAmount > 0 ? parsed.taxAmount.toFixed(2) : '');
        setInvTotal(parsed.total > 0 ? parsed.total.toFixed(2) : '');
        setUploadNotice('XML del SRI leído automáticamente. Verifica los datos y guarda.');
      } else {
        setUploadNotice('Archivo XML cargado. Completa manualmente los datos del comprobante.');
      }
      return;
    }

    if (file.type.startsWith('image/')) {
      const compressed = await compressImageDataUrl(file);
      setInvFileDataUrl(compressed);
      setUploadNotice(
        compressed
          ? 'Imagen comprimida y adjuntada. Ingresa los montos de la factura para el cálculo del SRI.'
          : 'Imagen registrada (por tamaño solo se guardan los metadatos). Ingresa los montos.',
      );
      return;
    }

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      if (file.size <= MAX_INLINE_DATAURL_BYTES) {
        const reader = new FileReader();
        reader.onload = () => {
          setInvFileDataUrl(String(reader.result || ''));
        };
        reader.readAsDataURL(file);
        setUploadNotice('PDF adjuntado correctamente. Completa los valores de la factura.');
      } else {
        setUploadNotice(
          'PDF registrado (supera 180 KB; se conservan los datos y referencia del archivo). Completa los valores.',
        );
      }
    } else {
      setUploadNotice('Archivo adjuntado. Completa los campos del comprobante.');
    }
  };

  const resetUploadForm = () => {
    setEditingInvoiceId(null);
    setInvDirection('compra');
    setInvDate(new Date().toISOString().slice(0, 10));
    setInvRuc('');
    setInvName('');
    setInvNumber('');
    setInvAccessKey('');
    setInvAuthNumber('');
    setInvSubtotal0('');
    setInvSubtotalTaxed('');
    setInvTaxRatePct(
      state.config.defaultTaxRate !== null
        ? String(round2(state.config.defaultTaxRate * 100))
        : '',
    );
    setInvTaxAmount('');
    setInvTotal('');
    setInvSustento('Inventario / Mercadería');
    setInvNotes('');
    setInvFileName('');
    setInvFileMime('');
    setInvFileSize(0);
    setInvFileDataUrl(undefined);
    setInvXmlContent(undefined);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleStartEditUploadedInvoice = (inv: UploadedInvoice) => {
    setEditingInvoiceId(inv.id);
    setInvDirection(inv.direction);
    setInvDate(inv.issueDate);
    setInvRuc(inv.issuerRuc);
    setInvName(inv.issuerName);
    setInvNumber(inv.invoiceNumber);
    setInvAccessKey(inv.accessKey);
    setInvAuthNumber(inv.authorizationNumber);
    setInvSubtotal0(inv.subtotal0 > 0 ? inv.subtotal0.toFixed(2) : '');
    setInvSubtotalTaxed(inv.subtotalTaxed > 0 ? inv.subtotalTaxed.toFixed(2) : '');
    setInvTaxRatePct(inv.taxRate > 0 ? String(round2(inv.taxRate * 100)) : '0');
    setInvTaxAmount(inv.taxAmount > 0 ? inv.taxAmount.toFixed(2) : '');
    setInvTotal(inv.total.toFixed(2));
    setInvSustento(inv.sustento || 'Inventario / Mercadería');
    setInvNotes(inv.notes || '');
    setInvFileName(inv.fileName);
    setInvFileMime(inv.fileMimeType);
    setInvFileSize(inv.fileSize);
    setInvFileDataUrl(inv.fileDataUrl);
    setInvXmlContent(inv.xmlContent);
    setUploadNotice(`Editando factura ${inv.invoiceNumber} de ${inv.issuerName}.`);
  };

  const handleSaveUploadedInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    const s0 = round2(Math.max(0, Number(invSubtotal0) || 0));
    const st = round2(Math.max(0, Number(invSubtotalTaxed) || 0));
    const pct = Math.max(0, Number(invTaxRatePct) || 0);
    const tax =
      invTaxAmount.trim() !== ''
        ? round2(Math.max(0, Number(invTaxAmount) || 0))
        : round2(st * (pct / 100));
    const tot =
      invTotal.trim() !== ''
        ? round2(Math.max(0, Number(invTotal) || 0))
        : round2(s0 + st + tax);

    if (!invName.trim() || tot <= 0) {
      setUploadNotice('Ingresa la razón social del emisor y un monto mayor a $0.00.');
      return;
    }

    const existing = editingInvoiceId
      ? state.uploadedInvoices.find((i) => i.id === editingInvoiceId)
      : undefined;

    const record: UploadedInvoice = {
      id: existing ? existing.id : `uinv_${Date.now()}`,
      direction: invDirection,
      issueDate: invDate || new Date().toISOString().slice(0, 10),
      issuerRuc: invRuc.trim(),
      issuerName: invName.trim(),
      invoiceNumber: invNumber.trim() || '001-001-000000001',
      accessKey: invAccessKey.trim(),
      authorizationNumber: invAuthNumber.trim() || invAccessKey.trim(),
      subtotal0: s0,
      subtotalTaxed: st,
      taxRate: round2(pct / 100),
      taxAmount: tax,
      total: tot,
      sustento: invSustento,
      fileName: invFileName || 'Registro manual',
      fileMimeType: invFileMime || 'text/plain',
      fileSize: invFileSize,
      fileDataUrl: invFileDataUrl,
      xmlContent: invXmlContent,
      notes: invNotes.trim(),
      uploadedAt: existing ? existing.uploadedAt : new Date().toISOString(),
    };

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          uploadedInvoices: existing
            ? prev.uploadedInvoices.map((i) => (i.id === record.id ? record : i))
            : [record, ...prev.uploadedInvoices],
        },
        {
          action: existing ? 'editar' : 'crear',
          entity: 'Factura SRI',
          detail: `${record.issuerName} · ${record.invoiceNumber} (${formatUSD(record.total)})`,
        },
      ),
    );

    setDeclPeriod(record.issueDate.slice(0, 7));
    resetUploadForm();
    const msg = existing
      ? 'Factura actualizada y recalculada en el período del SRI.'
      : 'Factura subida y sumada automáticamente al período del SRI.';
    setUploadNotice(msg);
    showToast(existing ? 'Factura actualizada' : 'Factura registrada para SRI');
  };

  const handleDeleteUploadedInvoice = async (inv: UploadedInvoice) => {
    const ok = await confirm({
      title: 'Eliminar factura SRI',
      message: `¿Eliminar la factura ${inv.invoiceNumber} de ${inv.issuerName} (${formatUSD(inv.total)})? Se recalculará el Formulario 104 del período.`,
      confirmLabel: 'Eliminar factura',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          uploadedInvoices: prev.uploadedInvoices.filter((i) => i.id !== inv.id),
        },
        {
          action: 'eliminar',
          entity: 'Factura SRI',
          detail: `${inv.issuerName} · ${inv.invoiceNumber}`,
        },
      ),
    );
    if (editingInvoiceId === inv.id) {
      resetUploadForm();
    }
    showToast('Factura eliminada del período SRI', 'warning');
  };

  const handleDownloadAtsXml = () => {
    const atsXml = buildSriAtsXml(state, declPeriod);
    downloadTextFile(
      `ATS_${declPeriod}_${state.config.ruc || 'barcito_diana'}.xml`,
      atsXml,
      'application/xml;charset=utf-8',
    );
  };

  const handleDownloadForm104Csv = () => {
    const csv = buildCsvContent(
      ['Concepto Formulario 104 IVA', 'Período', 'Valor USD'],
      [
        ['Ventas Tarifa > 0% (Base Imponible)', declPeriod, monthlySummary.salesTaxedBase.toFixed(2)],
        ['Ventas Tarifa 0%', declPeriod, monthlySummary.salesZeroBase.toFixed(2)],
        ['IVA Cobrado en Ventas (Débito Fiscal)', declPeriod, monthlySummary.salesTaxAmount.toFixed(2)],
        ['Compras Gravadas con Factura (Base Imponible)', declPeriod, monthlySummary.purchasesTaxedBase.toFixed(2)],
        ['Compras Tarifa 0% con Factura', declPeriod, monthlySummary.purchasesZeroBase.toFixed(2)],
        ['IVA Pagado en Compras (Crédito Tributario)', declPeriod, monthlySummary.purchasesTaxAmount.toFixed(2)],
        ['Crédito Tributario Mes Anterior', declPeriod, monthlySummary.prevTaxCredit.toFixed(2)],
        ['Retenciones de IVA Recibidas', declPeriod, monthlySummary.withholdingTax.toFixed(2)],
        ['Impuesto a Pagar al SRI', declPeriod, monthlySummary.taxPayable.toFixed(2)],
        ['Crédito Tributario para Próximo Mes', declPeriod, monthlySummary.nextTaxCredit.toFixed(2)],
      ],
    );
    downloadTextFile(`Resumen_Form104_IVA_${declPeriod}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleSaveDeclaration = (e: React.FormEvent) => {
    e.preventDefault();
    const record: SriDeclaration = {
      id: `decl_${declPeriod}_${Date.now()}`,
      period: declPeriod,
      formCode: '104',
      salesTaxedBase: monthlySummary.salesTaxedBase,
      salesZeroBase: monthlySummary.salesZeroBase,
      salesTaxAmount: monthlySummary.salesTaxAmount,
      purchasesTaxedBase: monthlySummary.purchasesTaxedBase,
      purchasesZeroBase: monthlySummary.purchasesZeroBase,
      purchasesTaxAmount: monthlySummary.purchasesTaxAmount,
      prevTaxCredit: monthlySummary.prevTaxCredit,
      withholdingTax: monthlySummary.withholdingTax,
      taxPayable: monthlySummary.taxPayable,
      nextTaxCredit: monthlySummary.nextTaxCredit,
      status: declStatus,
      sriReceiptNumber: declReceiptNumber.trim(),
      filedAt: new Date().toISOString(),
      notes: declNotes.trim(),
    };

    onUpdateState((prev) => ({
      ...prev,
      sriDeclarations: [
        record,
        ...prev.sriDeclarations.filter((d) => d.period !== declPeriod),
      ],
    }));

    setDeclMsg(`Declaración del período ${declPeriod} guardada como "${declStatus}".`);
    showToast(`Declaración ${declPeriod} guardada`);
    setTimeout(() => setDeclMsg(''), 3500);
  };

  const handleUpdateDeclarationStatus = (id: string, status: SriDeclarationStatus) => {
    onUpdateState((prev) => ({
      ...prev,
      sriDeclarations: prev.sriDeclarations.map((d) => (d.id === id ? { ...d, status } : d)),
    }));
    showToast('Estado de declaración actualizado');
  };

  const handleDeleteDeclaration = async (decl: SriDeclaration) => {
    const ok = await confirm({
      title: 'Eliminar declaración SRI',
      message: `¿Eliminar la declaración Form. 104 del período ${decl.period}?`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          sriDeclarations: prev.sriDeclarations.filter((d) => d.id !== decl.id),
        },
        {
          action: 'eliminar',
          entity: 'Declaración SRI',
          detail: `Form. 104 período ${decl.period}`,
        },
      ),
    );
    showToast('Declaración eliminada', 'warning');
  };

  const saleColumns: TableColumn<Sale>[] = [
    {
      key: 'sequential',
      header: 'Secuencial / Clave',
      sortValue: (s) => s.invoiceSequential,
      render: (sale) => (
        <div>
          <p className="font-mono font-semibold text-[#18181B] dark:text-[#FAFAFA]">
            {sale.invoiceSequential}
          </p>
          <p className="font-mono text-[10px] text-[#71717A] dark:text-[#A1A1AA] truncate max-w-[180px]">
            {sale.accessKey}
          </p>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Fecha',
      sortValue: (s) => s.createdAt,
      render: (sale) => (
        <span className="text-[#71717A] dark:text-[#A1A1AA] whitespace-nowrap">
          {formatDateTime(sale.createdAt)}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Cliente',
      sortValue: (s) => s.customerName,
      render: (sale) => (
        <div>
          <p className="font-medium text-[#18181B] dark:text-[#FAFAFA]">{sale.customerName}</p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono">
            {sale.customerIdNumber}
          </p>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Subt / IVA / Total',
      align: 'right',
      sortValue: (s) => s.total,
      render: (sale) => (
        <div className="font-mono tabular-nums">
          <p className="font-semibold text-[#18181B] dark:text-[#FAFAFA]">{formatUSD(sale.total)}</p>
          <p className="text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
            Sub {formatUSD(sale.subtotal)} · IVA {formatUSD(sale.taxTotal)}
          </p>
        </div>
      ),
    },
    {
      key: 'invoiceStatus',
      header: 'Estado SRI',
      sortValue: (s) => s.invoiceStatus,
      render: (sale) => (
        <select
          value={sale.invoiceStatus}
          disabled={sale.status === 'anulada'}
          onChange={(e) => handleUpdateInvoiceStatus(sale.id, e.target.value as InvoiceStatus)}
          aria-label={`Estado SRI de ${sale.invoiceSequential}`}
          className="px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs text-[#18181B] dark:text-[#FAFAFA]"
        >
          <option value="borrador">Borrador (Prueba)</option>
          <option value="pendiente">Pendiente envío</option>
          <option value="autorizada">Autorizada</option>
          <option value="error">Error de envío</option>
          <option value="anulada">Anulada</option>
        </select>
      ),
    },
    {
      key: 'docs',
      header: 'Documentos',
      align: 'right',
      render: (sale) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => onOpenReceipt(sale, 'ticket')}
            className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            Ticket
          </button>
          <button
            type="button"
            onClick={() => onOpenReceipt(sale, 'ride')}
            className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            RIDE
          </button>
          <button
            type="button"
            onClick={() => onOpenReceipt(sale, 'xml')}
            className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            XML
          </button>
        </div>
      ),
    },
  ];

  const uploadedInvoiceColumns: TableColumn<UploadedInvoice>[] = [
    {
      key: 'issueDate',
      header: 'Fecha / Tipo',
      sortValue: (inv) => inv.issueDate,
      render: (inv) => (
        <div className="whitespace-nowrap">
          <p className="font-mono text-[#18181B] dark:text-[#FAFAFA]">{inv.issueDate}</p>
          <p
            className={`text-[11px] font-medium ${
              inv.direction === 'compra'
                ? 'text-[#52525B] dark:text-[#A1A1AA]'
                : inv.direction === 'venta'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[#9A3412] dark:text-[#D97706]'
            }`}
          >
            {inv.direction === 'compra'
              ? 'Compra'
              : inv.direction === 'venta'
              ? 'Venta'
              : 'N. Crédito'}
          </p>
        </div>
      ),
    },
    {
      key: 'issuerName',
      header: 'Emisor / Factura',
      sortValue: (inv) => inv.issuerName,
      render: (inv) => (
        <div>
          <p className="font-medium text-[#18181B] dark:text-[#FAFAFA]">{inv.issuerName}</p>
          <p className="font-mono text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            {inv.invoiceNumber} · RUC {inv.issuerRuc || 'S/N'}
          </p>
          <p className="text-[10px] text-[#71717A] dark:text-[#A1A1AA] truncate max-w-[200px]">
            {inv.fileName}
          </p>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Base / IVA / Total',
      align: 'right',
      sortValue: (inv) => inv.total,
      render: (inv) => (
        <div className="font-mono tabular-nums whitespace-nowrap">
          <p className="font-semibold text-[#18181B] dark:text-[#FAFAFA]">{formatUSD(inv.total)}</p>
          <p className="text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
            Base {formatUSD(inv.subtotal0 + inv.subtotalTaxed)} · IVA {formatUSD(inv.taxAmount)}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (inv) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {(inv.xmlContent || inv.fileDataUrl) && (
            <button
              type="button"
              onClick={() => setPreviewInvoice(inv)}
              aria-label={`Ver adjunto de ${inv.invoiceNumber}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleStartEditUploadedInvoice(inv)}
            aria-label={`Editar factura ${inv.invoiceNumber}`}
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDeleteUploadedInvoice(inv)}
            aria-label={`Eliminar factura ${inv.invoiceNumber}`}
            className="p-1.5 rounded-md border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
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
          <h2 className="text-2xl font-semibold tracking-tight font-display text-[#18181B] dark:text-[#FAFAFA]">
            Comprobantes, Facturas y Declaración SRI
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Emisión electrónica · Subida de facturas XML/PDF/foto · Anexo ATS y Formulario 104
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('comprobantes')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              subTab === 'comprobantes'
                ? 'bg-[#9A3412] text-white'
                : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA]'
            }`}
          >
            Comprobantes Emitidos
          </button>
          <button
            type="button"
            onClick={() => setSubTab('declarar')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              subTab === 'declarar'
                ? 'bg-[#9A3412] text-white'
                : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA]'
            }`}
          >
            Subir Facturas y Declarar SRI
          </button>
          <button
            type="button"
            onClick={() => setSubTab('config')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              subTab === 'config'
                ? 'bg-[#9A3412] text-white'
                : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA]'
            }`}
          >
            Configuración Tributaria e IVA
          </button>
        </div>
      </div>

      {/* Legal Notice Banner */}
      <div className="p-3.5 rounded-lg border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] flex items-start gap-3 text-xs">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#9A3412] dark:text-[#D97706]" />
        <div className="space-y-0.5">
          <p className="font-semibold text-[#18181B] dark:text-[#FAFAFA]">
            Ambiente actual:{' '}
            {state.config.sriEnvironment === 'pruebas'
              ? 'Borrador previo (sin validez tributaria)'
              : 'PRODUCCIÓN'}
          </p>
          <p className="text-[#52525B] dark:text-[#A1A1AA]">
            Los XML, Anexo ATS y cálculos del Formulario 104 preparan las declaraciones de{' '}
            <strong className="text-[#18181B] dark:text-[#FAFAFA]">{state.config.businessName}</strong>. El envío legal definitivo se realiza en el portal oficial del SRI o mediante conector con firma electrónica (.p12).
          </p>
        </div>
      </div>

      {subTab === 'comprobantes' && (
        <div className="space-y-4">
          <DataTableShell
            rows={filteredSales}
            columns={saleColumns}
            rowKey={(s) => s.id}
            searchQuery={salesSearch}
            onSearchChange={setSalesSearch}
            searchPlaceholder="Buscar secuencial, cliente, RUC o clave..."
            defaultSort={{ key: 'createdAt', dir: 'desc' }}
            filterSlot={
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'borrador', label: 'Borradores' },
                    { id: 'pendiente', label: 'Pendientes' },
                    { id: 'autorizada', label: 'Autorizadas' },
                    { id: 'error', label: 'Con Error' },
                    { id: 'anulada', label: 'Anuladas' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                      statusFilter === st.id
                        ? 'border-[#9A3412] bg-[#9A3412] text-white'
                        : 'border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            }
            emptyTitle={
              state.sales.length === 0
                ? 'Aún no se han emitido comprobantes'
                : 'Sin comprobantes para este filtro'
            }
            emptyDescription={
              state.sales.length === 0
                ? 'Cada venta cobrada en Mesas/POS genera automáticamente su ticket, RIDE y XML preliminar.'
                : 'Prueba cambiando el estado SRI o el texto de búsqueda.'
            }
          />
        </div>
      )}

      {subTab === 'declarar' && (
        <div className="space-y-5">
          {/* Period selector bar */}
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Landmark className="w-4 h-4 text-[#9A3412] dark:text-[#D97706] shrink-0" />
              <div>
                <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                  Período Fiscal a Declarar
                </h3>
                <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  Consolida tus ventas del POS y facturas subidas de compras y gastos del mes
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="sri-period-input"
                className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
              >
                Mes fiscal:
              </label>
              <input
                id="sri-period-input"
                type="month"
                value={declPeriod}
                onChange={(e) => setDeclPeriod(e.target.value)}
                className="px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs text-[#18181B] dark:text-[#FAFAFA]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left 7 cols: Upload Invoices + Uploaded List */}
            <div className="lg:col-span-7 space-y-5">
              <form
                onSubmit={handleSaveUploadedInvoice}
                className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5E4] dark:border-[#27272A]">
                  <div className="flex items-center gap-2">
                    <FileUp className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
                    <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                      {editingInvoiceId
                        ? 'Editar Factura Subida (SRI)'
                        : 'Subir Factura (XML SRI, PDF o Foto)'}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {editingInvoiceId && (
                      <button
                        type="button"
                        onClick={resetUploadForm}
                        className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium inline-flex items-center gap-1 text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancelar edición</span>
                      </button>
                    )}
                    <label className="cursor-pointer px-3 py-1.5 rounded-md border border-[#9A3412] text-[#9A3412] dark:text-[#D97706] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#9A3412]/5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Seleccionar archivo</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xml,.pdf,image/*"
                        onChange={handleInvoiceFileSelect}
                        aria-label="Subir archivo de factura XML, PDF o imagen"
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {invFileName && (
                  <div className="px-3 py-2 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between text-xs">
                    <span className="font-medium text-[#18181B] dark:text-[#FAFAFA] truncate">
                      Archivo: {invFileName}
                    </span>
                    <span className="font-mono tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                      {(invFileSize / 1024).toFixed(1)} KB
                    </span>
                  </div>
                )}

                {uploadNotice && (
                  <p className="text-xs text-[#9A3412] dark:text-[#D97706] bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] rounded-md px-3 py-2">
                    {uploadNotice}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Tipo de comprobante
                    </label>
                    <select
                      value={invDirection}
                      onChange={(e) => setInvDirection(e.target.value as UploadedInvoiceDirection)}
                      className={INPUT_CLASS}
                    >
                      <option value="compra">Compra / Gasto (Crédito IVA)</option>
                      <option value="venta">Venta Externa (Débito IVA)</option>
                      <option value="nota_credito">Nota de Crédito Compra</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Fecha de emisión
                    </label>
                    <input
                      type="date"
                      required
                      value={invDate}
                      onChange={(e) => setInvDate(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Sustento / Categoría
                    </label>
                    <select
                      value={invSustento}
                      onChange={(e) => setInvSustento(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="Inventario / Mercadería">Inventario / Mercadería</option>
                      <option value="Gasto operativo">Gasto operativo / Servicios</option>
                      <option value="Activo / Equipamiento">Activo / Equipamiento</option>
                      <option value="Venta">Venta</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      RUC Emisor / Proveedor
                    </label>
                    <input
                      type="text"
                      value={invRuc}
                      onChange={(e) => setInvRuc(e.target.value)}
                      placeholder="Ej. 0990001112001"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Razón Social / Nombre *
                    </label>
                    <input
                      type="text"
                      required
                      value={invName}
                      onChange={(e) => setInvName(e.target.value)}
                      placeholder="Ej. Cervecería Nacional / Distribuidora"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      N° Factura
                    </label>
                    <input
                      type="text"
                      value={invNumber}
                      onChange={(e) => setInvNumber(e.target.value)}
                      placeholder="001-001-000000123"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Clave de Acceso / Autorización SRI
                    </label>
                    <input
                      type="text"
                      value={invAccessKey}
                      onChange={(e) => setInvAccessKey(e.target.value)}
                      placeholder="49 dígitos (opcional en facturas físicas)"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Subtotal IVA 0% ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={invSubtotal0}
                      onChange={(e) => {
                        setInvSubtotal0(e.target.value);
                        recomputeAmountsFromBases(e.target.value, invSubtotalTaxed, invTaxRatePct);
                      }}
                      placeholder="0.00"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Subtotal con IVA ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={invSubtotalTaxed}
                      onChange={(e) => {
                        setInvSubtotalTaxed(e.target.value);
                        recomputeAmountsFromBases(invSubtotal0, e.target.value, invTaxRatePct);
                      }}
                      placeholder="0.00"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      % IVA
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={invTaxRatePct}
                      onChange={(e) => {
                        setInvTaxRatePct(e.target.value);
                        recomputeAmountsFromBases(invSubtotal0, invSubtotalTaxed, e.target.value);
                      }}
                      placeholder="Ej. 15"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Valor IVA ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={invTaxAmount}
                      onChange={(e) => setInvTaxAmount(e.target.value)}
                      placeholder="0.00"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Total Factura ($) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      required
                      value={invTotal}
                      onChange={(e) => setInvTotal(e.target.value)}
                      placeholder="0.00"
                      className={`${INPUT_CLASS} font-mono tabular-nums font-semibold`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Nota opcional
                    </label>
                    <input
                      type="text"
                      value={invNotes}
                      onChange={(e) => setInvNotes(e.target.value)}
                      placeholder="Detalle breve"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>
                      {editingInvoiceId
                        ? 'Guardar Cambios de Factura'
                        : 'Guardar Factura para Declaración SRI'}
                    </span>
                  </button>
                  {editingInvoiceId && (
                    <button
                      type="button"
                      onClick={resetUploadForm}
                      className="px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>

              <DataTableShell
                rows={filteredPeriodInvoices}
                columns={uploadedInvoiceColumns}
                rowKey={(inv) => inv.id}
                searchQuery={invSearch}
                onSearchChange={setInvSearch}
                searchPlaceholder="Buscar factura subida por emisor, RUC o número..."
                defaultSort={{ key: 'issueDate', dir: 'desc' }}
                filterSlot={
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'Todas' },
                        { id: 'compra', label: 'Compras' },
                        { id: 'venta', label: 'Ventas' },
                        { id: 'nota_credito', label: 'N/C' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setInvFilterDir(f.id)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                          invFilterDir === f.id
                            ? 'border-[#9A3412] bg-[#9A3412] text-white'
                            : 'border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                }
                emptyTitle={`Sin facturas subidas en ${declPeriod}`}
                emptyDescription="Sube un comprobante XML del SRI, PDF o foto arriba para acumular crédito tributario."
              />
            </div>

            {/* Right 5 cols: Liquidación Formulario 104 + ATS + Guardar Declaración */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#E7E5E4] dark:border-[#27272A]">
                  <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                    Liquidación Formulario 104 (IVA)
                  </h3>
                  <span className="font-mono tabular-nums text-xs text-[#71717A] dark:text-[#A1A1AA]">
                    {declPeriod}
                  </span>
                </div>

                {monthlySummary.purchasesWithoutInvoiceCount > 0 && (
                  <p className="text-xs text-[#9A3412] dark:text-[#D97706] bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] rounded-md px-3 py-2">
                    Tienes {monthlySummary.purchasesWithoutInvoiceCount} compra(s) en este mes sin factura subida aún para crédito tributario.
                  </p>
                )}

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#71717A] dark:text-[#A1A1AA]">
                      Ventas gravadas ({monthlySummary.posSalesCount} POS + {monthlySummary.uploadedSalesCount} subidas)
                    </span>
                    <span className="font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                      {formatUSD(monthlySummary.salesTaxedBase)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#71717A] dark:text-[#A1A1AA]">Ventas tarifa 0%</span>
                    <span className="font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                      {formatUSD(monthlySummary.salesZeroBase)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                    <span>(+) IVA Cobrado en Ventas</span>
                    <span className="font-mono tabular-nums text-[#9A3412] dark:text-[#D97706]">
                      {formatUSD(monthlySummary.salesTaxAmount)}
                    </span>
                  </div>

                  <div className="border-t border-[#E7E5E4] dark:border-[#27272A] my-2 pt-2 space-y-2">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#71717A] dark:text-[#A1A1AA]">
                        Compras gravadas ({monthlySummary.uploadedPurchasesCount} facturas)
                      </span>
                      <span className="font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                        {formatUSD(monthlySummary.purchasesTaxedBase)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#71717A] dark:text-[#A1A1AA]">Compras tarifa 0%</span>
                      <span className="font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                        {formatUSD(monthlySummary.purchasesZeroBase)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                      <span>(-) IVA Pagado en Compras</span>
                      <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        -{formatUSD(monthlySummary.purchasesTaxAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E7E5E4] dark:border-[#27272A]">
                    <div>
                      <label className="block text-[11px] text-[#71717A] dark:text-[#A1A1AA] mb-1">
                        (-) Crédito trib. mes anterior ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={prevCreditInput}
                        onChange={(e) => setPrevCreditInput(e.target.value)}
                        placeholder="0.00"
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#71717A] dark:text-[#A1A1AA] mb-1">
                        (-) Retenciones IVA ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={withholdingInput}
                        onChange={(e) => setWithholdingInput(e.target.value)}
                        placeholder="0.00"
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] mt-2 flex items-center justify-between gap-3">
                    <div>
                      <p
                        className={`text-[11px] font-semibold uppercase tracking-wide ${
                          monthlySummary.taxPayable > 0
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {monthlySummary.taxPayable > 0
                          ? 'Impuesto a Pagar al SRI'
                          : 'Crédito Tributario a Favor'}
                      </p>
                      <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                        {monthlySummary.taxPayable > 0
                          ? 'Saldo neto a declarar en Form. 104'
                          : 'Saldo a arrastrar al siguiente período'}
                      </p>
                    </div>
                    <p
                      className={`text-xl font-bold font-mono tabular-nums ${
                        monthlySummary.taxPayable > 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatUSD(
                        monthlySummary.taxPayable > 0
                          ? monthlySummary.taxPayable
                          : monthlySummary.nextTaxCredit,
                      )}
                    </p>
                  </div>
                </div>

                {/* Export ATS & Form 104 & SRI Portal */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadAtsXml}
                    className="px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] inline-flex items-center justify-center gap-1.5"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>Descargar ATS (.xml)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadForm104Csv}
                    className="px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Resumen 104 (.csv)</span>
                  </button>
                </div>

                <a
                  href="https://srienlinea.sri.gob.ec"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:bg-[#F4F4F5] dark:hover:bg-[#1C1C20] text-xs font-medium inline-flex items-center justify-center gap-1.5 text-[#18181B] dark:text-[#FAFAFA]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ir al Portal SRI en Línea para presentar</span>
                </a>

                {/* Register declaration */}
                <form
                  onSubmit={handleSaveDeclaration}
                  className="pt-3 border-t border-[#E7E5E4] dark:border-[#27272A] space-y-3"
                >
                  <p className="text-xs font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                    Registrar Declaración del Período
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[#71717A] dark:text-[#A1A1AA] mb-1">
                        Estado
                      </label>
                      <select
                        value={declStatus}
                        onChange={(e) => setDeclStatus(e.target.value as SriDeclarationStatus)}
                        className={INPUT_CLASS}
                      >
                        <option value="borrador">Borrador</option>
                        <option value="declarado">Declarado en SRI</option>
                        <option value="pagado">Declarado y Pagado</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#71717A] dark:text-[#A1A1AA] mb-1">
                        N° Comprobante / CEP SRI
                      </label>
                      <input
                        type="text"
                        value={declReceiptNumber}
                        onChange={(e) => setDeclReceiptNumber(e.target.value)}
                        placeholder="Ej. 1040987654"
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={declNotes}
                    onChange={(e) => setDeclNotes(e.target.value)}
                    placeholder="Observaciones (opcional)"
                    className={INPUT_CLASS}
                  />

                  {declMsg && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{declMsg}</span>
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium transition-colors"
                  >
                    Guardar Declaración {declPeriod}
                  </button>
                </form>
              </div>

              {/* Declaration History */}
              <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 space-y-3">
                <h4 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                  Historial de Declaraciones SRI
                </h4>
                {state.sriDeclarations.length === 0 ? (
                  <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] py-4 text-center">
                    Aún no has registrado declaraciones mensuales del SRI.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E7E5E4] dark:divide-[#27272A] border border-[#E7E5E4] dark:border-[#27272A] rounded-md overflow-hidden">
                    {state.sriDeclarations.map((d) => (
                      <div
                        key={d.id}
                        className="p-3 text-xs flex items-center justify-between gap-2 bg-[#FAFAFA]/50 dark:bg-[#0C0C0E]/50"
                      >
                        <div>
                          <p className="font-mono font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                            Form. 104 · {d.period}
                          </p>
                          <p className="text-[#71717A] dark:text-[#A1A1AA] tabular-nums">
                            {d.taxPayable > 0
                              ? `A pagar: ${formatUSD(d.taxPayable)}`
                              : `Crédito favor: ${formatUSD(d.nextTaxCredit)}`}
                            {d.sriReceiptNumber ? ` · CEP ${d.sriReceiptNumber}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={d.status}
                            onChange={(e) =>
                              handleUpdateDeclarationStatus(
                                d.id,
                                e.target.value as SriDeclarationStatus,
                              )
                            }
                            aria-label={`Estado declaración ${d.period}`}
                            className="px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-[11px] text-[#18181B] dark:text-[#FAFAFA]"
                          >
                            <option value="borrador">Borrador</option>
                            <option value="declarado">Declarado</option>
                            <option value="pagado">Pagado</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleDeleteDeclaration(d)}
                            aria-label={`Eliminar declaración ${d.period}`}
                            className="p-1.5 rounded-md border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'config' && (
        <form
          onSubmit={handleSaveTaxConfig}
          className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-6 max-w-2xl space-y-5"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-[#E7E5E4] dark:border-[#27272A]">
            <ShieldCheck className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
            <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              Datos Tributarios, Tarifa de IVA y Emisión SRI
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Nombre Comercial
              </label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Razón Social
              </label>
              <input
                type="text"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Ej. Nombre o Razón Social del propietario"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                RUC (13 dígitos)
              </label>
              <input
                type="text"
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
                placeholder="Ej. 0999999999001"
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label
                htmlFor="default-iva-pct"
                className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1"
              >
                Tarifa de IVA por defecto (%)
              </label>
              <input
                id="default-iva-pct"
                type="number"
                step="0.01"
                min={0}
                max={100}
                value={defaultTaxRatePct}
                onChange={(e) => setDefaultTaxRatePct(e.target.value)}
                placeholder="Vacío o ej. 15 ó 0"
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Ambiente SRI
              </label>
              <select
                value={sriEnv}
                onChange={(e) => setSriEnv(e.target.value as SriEnvironment)}
                className={INPUT_CLASS}
              >
                <option value="pruebas">Pruebas (sin validez tributaria)</option>
                <option value="produccion">Producción</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Próximo Secuencial
              </label>
              <input
                type="number"
                min={1}
                value={nextSeq}
                onChange={(e) => setNextSeq(e.target.value)}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Dirección Matriz
              </label>
              <input
                type="text"
                value={mainAddress}
                onChange={(e) => setMainAddress(e.target.value)}
                placeholder="Dirección principal del local"
                className={INPUT_CLASS}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Dirección Sucursal / Establecimiento
              </label>
              <input
                type="text"
                value={branchAddress}
                onChange={(e) => setBranchAddress(e.target.value)}
                placeholder="Dirección del punto de emisión"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Establecimiento (3 dígitos)
              </label>
              <input
                type="text"
                maxLength={3}
                value={estCode}
                onChange={(e) => setEstCode(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Punto de Emisión (3 dígitos)
              </label>
              <input
                type="text"
                maxLength={3}
                value={ptoCode}
                onChange={(e) => setPtoCode(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
          </div>

          {savedMsg && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedMsg}</span>
            </p>
          )}

          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Guardar Configuración Tributaria</span>
          </button>
        </form>
      )}

      {/* Preview Modal for Uploaded Invoice Attachment */}
      {previewInvoice && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPreviewInvoice(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Adjunto factura ${previewInvoice.invoiceNumber}`}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <div>
                <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                  {previewInvoice.issuerName} · {previewInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">{previewInvoice.fileName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                Cerrar
              </button>
            </div>

            {previewInvoice.xmlContent ? (
              <div className="space-y-3">
                <pre className="p-3 rounded-md bg-[#0C0C0E] text-[#FAFAFA] border border-[#27272A] text-[11px] font-mono overflow-x-auto max-h-80">
                  {previewInvoice.xmlContent}
                </pre>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      previewInvoice.fileName || `${previewInvoice.invoiceNumber}.xml`,
                      previewInvoice.xmlContent || '',
                      'application/xml;charset=utf-8',
                    )
                  }
                  className="px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar XML</span>
                </button>
              </div>
            ) : previewInvoice.fileDataUrl?.startsWith('data:image/') ? (
              <img
                src={previewInvoice.fileDataUrl}
                alt={`Factura ${previewInvoice.invoiceNumber}`}
                className="max-h-96 mx-auto rounded-md border border-[#E7E5E4] dark:border-[#27272A]"
              />
            ) : previewInvoice.fileDataUrl ? (
              <div className="space-y-3 text-center py-6">
                <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  Documento adjunto listo para descargar.
                </p>
                <a
                  href={previewInvoice.fileDataUrl}
                  download={previewInvoice.fileName || 'factura.pdf'}
                  className="px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar {previewInvoice.fileName}</span>
                </a>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
