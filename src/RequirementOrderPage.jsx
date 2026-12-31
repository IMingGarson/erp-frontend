import React, { useState, useEffect, useMemo, useRef } from "react";
import CustomDialog from "./components/customDialog";
import { fetchWithAuth } from "./utils/fetchWithAuth";
import {
  Printer,
  ReceiptText,
  FileText,
  Save,
  Plus,
  Trash2,
  PackageCheck,
  Search,
  ChevronDown,
  FlaskConical,
  AlertTriangle,
  Check,
  Database,
  Package,
  History,
  Loader2,
  ClipboardList,
} from "lucide-react";
import { useAuthStore } from "./store/authStore";

const USEAGE_THRESHOLD = 1.8;

const isDisposedBatch = (batch) => {
  if (!batch) return false;
  if (batch.is_active === false) return true;
  const dtype = String(batch.disposal_type || "")
    .trim()
    .toUpperCase();
  return Boolean(dtype && dtype !== "NONE");
};

function getTodayString(formatted = false) {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return formatted ? `${yyyy}-${mm}-${dd}` : `${yyyy}${mm}${dd}`;
}

// ==========================================
// 🌟 1. 核心：有理數 (分數) 高精度運算引擎
// ==========================================
function gcd(a, b) {
  return b === 0n ? a : gcd(b, a % b);
}

function toFraction(val) {
  try {
    if (val === null || val === undefined || val === "")
      return { n: 0n, d: 1n };
    const str = String(val).trim();

    if (isNaN(Number(str))) return { n: 0n, d: 1n };

    if (!str.includes(".")) return { n: BigInt(str), d: 1n };

    let [intPart, decPart] = str.split(".");
    if (!intPart || intPart === "-") intPart = intPart === "-" ? "-0" : "0";
    if (!decPart) decPart = "0";

    decPart = decPart.replace(/0+$/, "");
    if (decPart === "") decPart = "0";

    const decimals = decPart === "0" ? 0n : BigInt(decPart.length);
    const nStr = decPart === "0" ? intPart : intPart + decPart;

    const n = BigInt(nStr);
    const d = 10n ** decimals;

    const divisor = gcd(n < 0n ? -n : n, d);
    return { n: n / divisor, d: d / divisor };
  } catch (error) {
    return { n: 0n, d: 1n };
  }
}

function mulFrac(f1, f2) {
  const n = f1.n * f2.n;
  const d = f1.d * f2.d;
  const divisor = gcd(n < 0n ? -n : n, d);
  return { n: n / divisor, d: d / divisor };
}

function divFrac(f1, f2) {
  if (f2.n === 0n) return { n: 0n, d: 1n };
  const n = f1.n * f2.d;
  const d = f1.d * f2.n;
  const finalN = d < 0n ? -n : n;
  const finalD = d < 0n ? -d : d;
  const divisor = gcd(finalN < 0n ? -finalN : finalN, finalD);
  return { n: finalN / divisor, d: finalD / divisor };
}

function addFrac(f1, f2) {
  const n = f1.n * f2.d + f2.n * f1.d;
  const d = f1.d * f2.d;
  const divisor = gcd(n < 0n ? -n : n, d);
  return { n: n / divisor, d: d / divisor };
}

function fracToNumber(f) {
  return Number(f.n) / Number(f.d);
}

// ==========================================
// 🌟 2. 顯示精度格式化引擎
// ==========================================
function roundToDisplay(num, type) {
  if (num === null || num === undefined || isNaN(num) || num === "") return 0;
  if (type === "PACK") return Math.ceil(Number(num));

  const value = Number(num);
  if (value === 0) return 0;

  if (Math.abs(value) >= 0.01) {
    return Math.round(value * 100) / 100;
  } else {
    return Number(value.toFixed(4));
  }
}

function formatNum(num, type) {
  const rounded = roundToDisplay(num, type);
  if (rounded === 0) return "0";
  if (type === "PACK") return rounded.toString();

  return rounded.toLocaleString("en-US", {
    maximumFractionDigits: 4,
  });
}

function getContainedAdditives(
  matId,
  boms,
  materials,
  multiplierFrac = { n: 1n, d: 1n },
) {
  const results = {};
  const children = boms.filter((b) => String(b.parent?.id) === String(matId));

  children.forEach((c) => {
    const childMat = materials.find(
      (m) => String(m.id) === String(c.child?.id || c.child),
    );
    if (!childMat) return;

    const baseQtyF = toFraction(c.base_quantity || "1");
    const reqQtyF = toFraction(c.quantity_required || "0");
    const ratioF = divFrac(reqQtyF, baseQtyF);
    const qtyF = mulFrac(multiplierFrac, ratioF);

    if (childMat.is_additive && childMat.legal_limit_percent) {
      if (!results[childMat.id])
        results[childMat.id] = {
          ...childMat,
          _qtyFrac: { n: 0n, d: 1n },
          qty: 0,
        };
      const r = results[childMat.id];
      r._qtyFrac = addFrac(r._qtyFrac, qtyF);
      r.qty = fracToNumber(r._qtyFrac);
    } else if (childMat.type === "SEMI" || childMat.type === "PRODUCT") {
      const deepResults = getContainedAdditives(
        childMat.id,
        boms,
        materials,
        qtyF,
      );
      Object.values(deepResults).forEach((dr) => {
        if (!results[dr.id])
          results[dr.id] = { ...dr, _qtyFrac: { n: 0n, d: 1n }, qty: 0 };
        const r = results[dr.id];
        r._qtyFrac = addFrac(r._qtyFrac, dr._qtyFrac);
        r.qty = fracToNumber(r._qtyFrac);
      });
    }
  });
  return results;
}

const generateBatchRemark = (batches, unit) => {
  const validBatches = (batches || []).filter((b) => Number(b.used) > 0);
  if (validBatches.length === 0) return "";

  const text = validBatches
    .map((b) => `${b.batch_number} x ${formatNum(b.used, "PACK")} ${unit}`)
    .join("\n");

  return text;
};

const TypeTag = ({ type }) => {
  const config = {
    RAW: {
      label: "原物料",
      css: "bg-emerald-50/90 text-emerald-700 border-emerald-200/80",
    },
    SEMI: {
      label: "半成品",
      css: "bg-purple-50/90 text-purple-700 border-purple-200/80",
    },
    PACK: {
      label: "包材",
      css: "bg-amber-50/90 text-amber-700 border-amber-200/80",
    },
    PRODUCT: {
      label: "成品",
      css: "bg-blue-50/90 text-blue-700 border-blue-200/80",
    },
    PACKAGING: {
      label: "包裝",
      css: "bg-orange-50/90 text-orange-700 border-orange-200/80",
    },
    STICKER: {
      label: "標籤",
      css: "bg-orange-50/90 text-orange-700 border-orange-200/80",
    },
    OTHER: {
      label: "其他",
      css: "bg-slate-50/90 text-slate-700 border-slate-200/80",
    },
  };
  const typeData = config[type] || {
    label: type,
    css: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-block text-center min-w-[68px] px-3 py-1 rounded-full text-xs uppercase tracking-wider font-bold border flex-shrink-0 ${typeData.css}`}
    >
      {typeData.label}
    </span>
  );
};

// ==========================================
// 共用精緻化 Dropdown
// ==========================================
const FilterableDropdown = ({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  renderItem,
  className,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const dropdownRef = useRef(null);

  const filteredOptions = options.filter(
    (opt) =>
      (opt.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (opt.code || "").toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const selectedOpt = options.find((o) => String(o.id) === String(value));
  const combinedClass =
    className || "w-full min-h-[44px] px-4 py-2 rounded-xl text-sm";

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target))
        setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        className={`flex justify-between items-center transition-all duration-200 shadow-2xs border ${
          disabled
            ? "bg-slate-50 text-slate-400 cursor-not-allowed border-slate-200"
            : isOpen
              ? "border-blue-500 ring-4 ring-blue-500/10 bg-blue-50/30"
              : "bg-white border-slate-200/90 hover:border-slate-300 text-slate-900"
        } ${combinedClass}`}
      >
        <span className="truncate pr-2 font-semibold">
          {selectedOpt ? (
            renderItem ? (
              renderItem(selectedOpt)
            ) : (
              selectedOpt.name
            )
          ) : (
            <span className={disabled ? "text-slate-400" : "text-slate-400"}>
              {placeholder}
            </span>
          )}
        </span>
        <ChevronDown
          size={18}
          className={`flex-shrink-0 transition-transform duration-200 ${disabled ? "text-slate-300" : isOpen ? "rotate-180 text-blue-500" : "text-slate-400"}`}
        />
      </button>

      {isOpen && !disabled && (
        <div className="absolute z-50 top-[calc(100%+8px)] left-0 min-w-full w-max max-w-[90vw] md:max-w-none bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-[0_12px_32px_rgba(15,23,42,0.12)] flex flex-col max-h-72 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="p-3 border-b border-slate-100 bg-slate-50/60 shrink-0 sticky top-0 z-10">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                autoFocus
                className="w-full h-10 border border-slate-200 bg-white rounded-xl pl-10 pr-4 text-sm font-medium focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-2xs"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          <div className="overflow-y-auto flex-1 p-2 custom-scrollbar">
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt) => {
                const isSelected = String(value) === String(opt.id);
                return (
                  <div
                    key={opt.id}
                    onClick={() => {
                      onChange(opt.id);
                      setIsOpen(false);
                      setSearchTerm("");
                    }}
                    className={`flex items-center justify-between px-4 py-3 text-sm rounded-xl cursor-pointer transition-all font-semibold mb-1 whitespace-nowrap ${isSelected ? "bg-blue-600 text-white shadow-sm" : "text-slate-700 hover:bg-blue-50/80 hover:text-blue-700"}`}
                  >
                    <span className="truncate pr-2">
                      {renderItem ? renderItem(opt) : opt.name}
                    </span>
                    {isSelected && (
                      <Check size={16} strokeWidth={3} className="text-white" />
                    )}
                  </div>
                );
              })
            ) : (
              <div className="px-4 py-8 text-center text-slate-400 text-sm font-medium flex flex-col items-center justify-center gap-2">
                <Package size={28} className="opacity-20" /> 無結果
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ==========================================
// MRP 添加物法規驗算面板
// ==========================================
const AdditiveWarningPanel = ({ alloc, materials, boms }) => {
  if (!alloc || !alloc._base_qty) return null;
  const baseQty = alloc._base_qty;
  const additiveSummary = {};

  Object.keys(alloc).forEach((matId) => {
    if (matId === "_base_qty" || matId === "_productId") return;
    const matInfo = materials.find((m) => String(m.id) === String(matId));
    if (!matInfo) return;

    const totalUsed = (alloc[matId].batches || []).reduce(
      (sum, b) => sum + (parseFloat(b.used) || 0),
      0,
    );
    if (totalUsed <= 0) return;

    if (matInfo.is_additive && matInfo.legal_limit_percent) {
      if (!additiveSummary[matId])
        additiveSummary[matId] = {
          code: matInfo.code,
          name: matInfo.name,
          limit: parseFloat(matInfo.legal_limit_percent),
          totalUsed: 0,
        };
      additiveSummary[matId].totalUsed += totalUsed;
    } else if (matInfo.type === "SEMI" || matInfo.type === "PRODUCT") {
      const embedded = getContainedAdditives(matId, boms, materials, {
        n: 1n,
        d: 1n,
      });
      Object.values(embedded).forEach((ea) => {
        const contributedQty = totalUsed * ea.qty;
        if (!additiveSummary[ea.id])
          additiveSummary[ea.id] = {
            code: ea.code,
            name: ea.name,
            limit: parseFloat(ea.legal_limit_percent),
            totalUsed: 0,
          };
        additiveSummary[ea.id].totalUsed += contributedQty;
      });
    }
  });

  const warnings = [];
  Object.values(additiveSummary).forEach((add) => {
    const usagePercent = (add.totalUsed / baseQty) * 100;
    if (usagePercent > add.limit)
      warnings.push({
        ...add,
        usagePercent,
        maxAllowed: baseQty * (add.limit / 100),
      });
  });

  if (warnings.length === 0) return null;

  return (
    <div className="mb-6 bg-rose-50/80 border border-rose-200/80 rounded-2xl p-5 shadow-2xs animate-in fade-in zoom-in-95">
      <h4 className="text-rose-800 font-bold text-sm flex items-center gap-2 mb-4">
        <FlaskConical size={18} strokeWidth={2.5} /> 法規添加物限量超標警示
      </h4>
      <div className="space-y-3">
        {warnings.map((w, i) => (
          <div
            key={i}
            className="bg-white rounded-2xl p-4 border border-rose-100 flex flex-col sm:flex-row justify-between sm:items-center gap-3 shadow-2xs"
          >
            <div>
              <span className="font-bold text-slate-900 mr-3 text-[15px]">
                {w.name}
              </span>
              <span className="text-xs bg-rose-50 text-rose-700 px-2.5 py-1 rounded-full font-bold border border-rose-200/80">
                法定上限 {formatNum(w.limit)}%
              </span>
            </div>
            <div className="text-sm font-medium text-slate-700 flex items-center gap-3 bg-slate-50/90 px-4 py-2 rounded-xl border border-slate-200/60">
              <span>
                總用量:{" "}
                <span className="font-mono font-bold text-rose-600">
                  {formatNum(w.totalUsed)} KG
                </span>
              </span>
              <span className="text-slate-300">•</span>
              <span>
                佔比:{" "}
                <span className="font-mono font-bold text-rose-600 text-base">
                  {formatNum(w.usagePercent)}%
                </span>
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-rose-600 font-bold mt-4 flex items-center gap-2">
        <AlertTriangle size={16} />{" "}
        調整批號用量後，實際添加物比例已超出食安法規上限，目前已被系統鎖定。
      </p>
    </div>
  );
};

// ==========================================
// 🌟 3. Apple Style 重構版 BatchRow
// ==========================================
const BatchRow = ({
  orderId,
  matId,
  batch,
  batches = [],
  matType,
  unit,
  onSave,
  readyOnly = false,
}) => {
  const [tempValue, setTempValue] = useState(batch.used);
  useEffect(() => {
    setTempValue(batch.used);
  }, [batch.used]);

  const isModified = String(tempValue) !== String(batch.used);

  const handleInternalSave = () => {
    let val = tempValue;
    if (val !== "") {
      let parsedVal = parseFloat(val);
      if (isNaN(parsedVal) || parsedVal < 0) {
        setTempValue(batch.used);
        return;
      }
      if (parsedVal > batch.available)
        val =
          matType === "PACK" || matType === "OTHER" || matType === "STICKER"
            ? Math.floor(batch.available).toString()
            : batch.available.toString();
    }
    setTempValue(val);
    onSave(orderId, matId, batch.id, val);
  };

  const matchedDbBatch = batches.find((b) => String(b.id) === String(batch.id));
  const dbRemainingRaw =
    matchedDbBatch?.remaining_qty ??
    batch.remaining_qty ??
    batch.available ??
    0;
  const remainingQty = Math.max(0, parseFloat(dbRemainingRaw) || 0);
  const totalCapacity = Math.max(
    parseFloat(batch.available) || 0,
    remainingQty,
  );
  const usedQty = parseFloat(tempValue) || 0;
  const usagePercent =
    totalCapacity > 0 ? Math.min(100, (usedQty / totalCapacity) * 100) : 0;
  const isFullyUsed = usagePercent >= 100;

  return (
    <div
      className={`relative flex flex-col bg-white border rounded-[24px] p-5 w-full min-h-[164px] transition-all duration-200 ${
        isModified
          ? "shadow-[0_8px_24px_-6px_rgba(245,158,11,0.2)] border-amber-300 ring-4 ring-amber-400/15"
          : "border-slate-200/80 shadow-2xs hover:border-slate-300 hover:shadow-sm"
      }`}
    >
      <div className="flex justify-between items-start mb-4">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex items-center gap-2">
            <div
              className={`w-2 h-2 rounded-full shrink-0 ${
                usedQty > 0
                  ? isFullyUsed
                    ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]"
                    : "bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.6)]"
                  : "bg-slate-200"
              }`}
            />
            <h4 className="text-[16px] font-bold text-slate-900 tracking-tight truncate font-mono">
              {batch.batch_number}
            </h4>
          </div>
          {batch.received_date && (
            <span className="text-[11px] font-semibold text-slate-400 bg-slate-50 border border-slate-200/70 px-2.5 py-0.5 rounded-full w-fit">
              EXP {new Date(batch.received_date).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 mb-5">
        {!readyOnly ? (
          <>
            <div className="relative flex-1">
              <input
                type="text"
                inputMode="decimal"
                value={tempValue}
                onChange={(e) => setTempValue(e.target.value)}
                className={`w-full h-11 pl-3.5 pr-9 text-right text-base font-mono font-bold rounded-xl outline-none transition-all duration-200 border ${
                  isModified
                    ? "bg-amber-50/50 border-amber-300 text-amber-700 focus:bg-white focus:ring-4 focus:ring-amber-500/15"
                    : usedQty > 0
                      ? "bg-blue-50/30 border-blue-200 text-blue-700 focus:bg-white focus:ring-4 focus:ring-blue-500/15"
                      : "bg-slate-50/80 border-slate-200/90 text-slate-700 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15"
                }`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none select-none">
                {unit}
              </span>
            </div>
            <button
              onClick={handleInternalSave}
              disabled={!isModified}
              className={`h-11 px-4 rounded-full font-semibold text-xs transition-all duration-200 active:scale-95 border shrink-0 ${
                isModified
                  ? "bg-amber-500 text-white border-amber-600 shadow-2xs hover:bg-amber-600"
                  : "bg-slate-100/80 text-slate-400 border-slate-200/80 cursor-not-allowed"
              }`}
            >
              儲存
            </button>
          </>
        ) : (
          <div className="w-full h-11 bg-slate-50/80 border border-slate-200/70 rounded-xl flex items-center justify-end px-4">
            <span
              className={`text-base font-mono font-bold ${usedQty > 0 ? "text-blue-600" : "text-slate-400"}`}
            >
              {formatNum(tempValue, matType)}{" "}
              <span className="text-xs font-medium text-slate-400">{unit}</span>
            </span>
          </div>
        )}
      </div>

      <div className="mt-auto">
        <div className="flex justify-between items-end mb-2">
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
              本次分配
            </span>
            <span
              className={`text-sm font-bold font-mono ${usedQty > 0 ? "text-blue-600" : "text-slate-800"}`}
            >
              {formatNum(usedQty, matType)}
            </span>
          </div>
          <div className="flex flex-col text-right">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
              剩餘庫存
            </span>
            <span className="text-sm font-bold text-slate-500 font-mono">
              {formatNum(remainingQty, matType)}
            </span>
          </div>
        </div>
        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isFullyUsed
                ? "bg-amber-400"
                : usedQty > 0
                  ? "bg-blue-500"
                  : "bg-transparent"
            }`}
            style={{ width: `${usagePercent}%` }}
          />
        </div>
      </div>
    </div>
  );
};

// ==========================================
// 核心：支援無限遞迴展開的 庫存分配列表 Component
// ==========================================
const MaterialAllocationList = ({
  itemId,
  mrpId,
  mrpPlans = [],
  readyOnly = false,
  allocations,
  materials,
  boms,
  batches = [],
  expandedMaterials,
  toggleMaterialExpanded,
  handleBatchUsageSave,
  handlePreviewOrder,
  handlePrintOrder,
  handleConvertToProduction,
  handleDeleteDraft,
  isSubmitting,
  mrpAdditiveErrors = {},
}) => {
  const itemAlloc = allocations[itemId];
  if (!itemAlloc)
    return (
      <div className="p-4 text-slate-400 text-sm font-medium">
        尚未分配物料...
      </div>
    );

  const activeBatchIds = new Set(
    (batches || []).filter((b) => !isDisposedBatch(b)).map((b) => String(b.id)),
  );
  const activeBatchNumbers = new Set(
    (batches || [])
      .filter((b) => !isDisposedBatch(b))
      .map((b) => String(b.batch_number || "").trim())
      .filter(Boolean),
  );

  const isBatchAllowed = (b) => {
    if (!b || isDisposedBatch(b)) return false;
    if (activeBatchIds.size === 0 && activeBatchNumbers.size === 0) return true;
    const matchId =
      b.id !== undefined && b.id !== null && activeBatchIds.has(String(b.id));
    const matchNum =
      b.batch_number && activeBatchNumbers.has(String(b.batch_number).trim());
    return matchId || matchNum;
  };

  const baseQty = itemAlloc._base_qty;
  const parentProductId = itemAlloc._productId;

  const sortedMaterials = Object.entries(itemAlloc)
    .filter(([k]) => k !== "_base_qty" && k !== "_productId")
    .sort(([idA, matA], [idB, matB]) => {
      const bomA = boms.find(
        (b) =>
          String(b.parent?.id) === String(parentProductId) &&
          String(b.child?.id) === String(idA),
      );
      const bomB = boms.find(
        (b) =>
          String(b.parent?.id) === String(parentProductId) &&
          String(b.child?.id) === String(idB),
      );

      const seqA = bomA?.sequence_num ? String(bomA.sequence_num).trim() : "";
      const seqB = bomB?.sequence_num ? String(bomB.sequence_num).trim() : "";

      if (seqA && seqB) {
        const cmp = seqA.localeCompare(seqB, undefined, {
          numeric: true,
          sensitivity: "base",
        });
        if (cmp !== 0) return cmp;
      } else if (seqA && !seqB) {
        return -1;
      } else if (!seqA && seqB) {
        return 1;
      }

      const typePriority = {
        SEMI: 1,
        RAW: 2,
        PACK: 3,
        PRODUCT: 4,
        STICKER: 5,
        OTHER: 6,
      };
      const pA = typePriority[matA.type?.toUpperCase()] || 99;
      const pB = typePriority[matB.type?.toUpperCase()] || 99;
      if (pA !== pB) return pA - pB;
      return matB.requiredQty - matA.requiredQty;
    });

  if (sortedMaterials.length === 0)
    return (
      <div className="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-2xl bg-white shadow-2xs text-sm font-medium">
        此項目無須分配底層物料庫存，子單據已負責其原料。
      </div>
    );

  return (
    <div className="w-full min-w-0">
      <AdditiveWarningPanel
        alloc={itemAlloc}
        materials={materials}
        boms={boms}
      />

      <div className="space-y-3.5">
        {sortedMaterials.map(([matId, mat]) => {
          const matInfo = materials.find((m) => String(m.id) === String(matId));
          const isAdditive = matInfo?.is_additive;
          const limitPercent = parseFloat(matInfo?.legal_limit_percent);

          const filteredBatches = (mat.batches || []).filter(isBatchAllowed);

          const totalAllocated = filteredBatches.reduce(
            (sum, b) => sum + (parseFloat(b.used) || 0),
            0,
          );

          let hasAdditiveError = false;
          let usagePercent = 0;
          let maxAllowedQty = 0;

          if (isAdditive && !isNaN(limitPercent) && baseQty) {
            usagePercent = (totalAllocated / baseQty) * 100;
            maxAllowedQty = baseQty * (limitPercent / 100);
            hasAdditiveError = usagePercent > limitPercent;
          }

          const isSemi = mat.type?.toUpperCase() === "SEMI";
          const childPlan = isSemi
            ? mrpPlans.find(
                (p) =>
                  p.parent_id === mrpId &&
                  String(p.product_id) === String(matId),
              )
            : null;
          const canExpand = !isSemi || (isSemi && childPlan);

          const isUnder = !isSemi && totalAllocated < mat.requiredQty - 0.0001;
          const isOver = totalAllocated > mat.maxQty + 0.0001;
          const expandedKey = `${itemId}-${matId}`;
          const isExpanded = expandedMaterials.includes(expandedKey);

          const borderColor = hasAdditiveError
            ? "border-rose-300 ring-4 ring-rose-400/10"
            : isUnder
              ? "border-amber-200/90"
              : isOver
                ? "border-purple-200/90"
                : "border-slate-200/80";
          const bgColor = hasAdditiveError
            ? "bg-rose-50/40"
            : isUnder
              ? "bg-amber-50/25"
              : isOver
                ? "bg-purple-50/20"
                : "bg-white";
          const sortedBatches = [...filteredBatches].sort(
            (a, b) => (parseFloat(b.used) || 0) - (parseFloat(a.used) || 0),
          );

          const currentBom = boms.find(
            (b) =>
              String(b.parent?.id) === String(parentProductId) &&
              String(b.child?.id) === String(matId),
          );
          const seqLabel = currentBom?.sequence_num
            ? `#${currentBom.sequence_num} `
            : "";

          return (
            <div
              key={matId}
              className={`border rounded-[24px] overflow-hidden transition-all shadow-2xs ${borderColor}`}
            >
              <div
                className={`p-4 md:p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 ${
                  canExpand ? "cursor-pointer hover:bg-slate-50/80" : ""
                } transition-colors ${bgColor}`}
                onClick={() => {
                  if (canExpand) toggleMaterialExpanded(expandedKey);
                }}
              >
                <div className="flex flex-wrap items-center gap-2.5 md:gap-3 flex-1 min-w-0">
                  <span className="w-6 h-6 flex items-center justify-center text-slate-400 text-xs rounded-full bg-slate-100/80 shrink-0 font-bold">
                    {canExpand ? (isExpanded ? "▼" : "▶") : "•"}
                  </span>
                  <TypeTag type={mat.type} />
                  {isAdditive && (
                    <span className="bg-orange-50 text-orange-700 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 border border-orange-200/80">
                      <FlaskConical size={13} strokeWidth={2.5} /> 法定添加物
                    </span>
                  )}
                  <span className="font-bold text-slate-900 truncate text-base md:text-[17px]">
                    <span className="text-slate-400 mr-1 font-mono text-xs">
                      {seqLabel}
                    </span>
                    {mat.materialName}
                  </span>
                  {mat.remark && mat.remark.length > 0 && (
                    <span className="text-xs text-slate-500 font-semibold whitespace-nowrap bg-slate-100/90 border border-slate-200/70 px-2.5 py-0.5 rounded-full">
                      {mat.remark}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 text-xs md:text-sm w-full lg:w-auto">
                  {hasAdditiveError && (
                    <div className="flex items-center gap-2 bg-rose-50 text-rose-700 px-3 py-1.5 rounded-full border border-rose-200/80">
                      <AlertTriangle size={15} strokeWidth={2.5} />
                      <span className="font-bold">
                        超標 {formatNum(usagePercent, 2)}%
                      </span>
                      <span className="text-xs font-bold bg-white px-2.5 py-0.5 rounded-full text-rose-800 border border-rose-200/60">
                        最多 {formatNum(maxAllowedQty, "RAW")} {mat.unit}
                      </span>
                    </div>
                  )}
                  {!hasAdditiveError && isUnder ? (
                    <span className="font-bold text-amber-800 bg-amber-50 px-3.5 py-1.5 rounded-full border border-amber-200/80">
                      缺料{" "}
                      {formatNum(mat.requiredQty - totalAllocated, mat.type)}{" "}
                      {mat.unit}
                    </span>
                  ) : !hasAdditiveError && !isSemi ? (
                    <span
                      className={`font-bold px-3.5 py-1.5 rounded-full border ${
                        isOver
                          ? "bg-purple-50 text-purple-700 border-purple-200/80"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                      }`}
                    >
                      已分配 {formatNum(totalAllocated, mat.type)} {mat.unit}
                    </span>
                  ) : isSemi ? (
                    <span className="font-bold px-3.5 py-1.5 rounded-full border bg-purple-50 text-purple-700 border-purple-200/80">
                      需生產 {formatNum(mat.requiredQty, mat.type)} {mat.unit}
                    </span>
                  ) : null}
                </div>
              </div>

              {isExpanded && !isSemi && (
                <div className="bg-slate-50/60 pt-5 pb-6 border-t border-slate-200/70 w-full min-w-0">
                  <div className="px-5 md:px-6 mb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-200/70 pb-4 gap-3">
                    <span className="text-sm font-bold text-slate-800 tracking-wide flex items-center gap-2">
                      📦 批號分配清單
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold bg-white px-4 py-2 rounded-full border border-slate-200/80 text-slate-500 shadow-2xs flex items-center gap-2">
                        總需求:{" "}
                        <b className="text-slate-900 font-mono text-base">
                          {formatNum(mat.requiredQty, mat.type)}
                        </b>{" "}
                        {mat.unit}
                      </span>
                    </div>
                  </div>
                  {sortedBatches.length > 0 ? (
                    <div className="flex overflow-x-auto gap-4 pb-4 pt-2 px-5 md:px-6 snap-x custom-scrollbar w-full min-w-0">
                      {sortedBatches.map((b) => (
                        <div
                          key={b.id}
                          className="w-[82vw] sm:w-[320px] md:w-[340px] flex-shrink-0 snap-start"
                        >
                          <BatchRow
                            orderId={itemId}
                            matId={matId}
                            batch={b}
                            batches={batches}
                            matType={mat.type}
                            unit={mat.unit}
                            onSave={handleBatchUsageSave}
                            readyOnly={readyOnly}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mx-5 md:mx-6 p-6 text-center text-slate-400 bg-white border border-dashed border-slate-200 rounded-2xl text-xs font-semibold">
                      此物料目前無可用批號（已處置批號已自動排除）
                    </div>
                  )}
                </div>
              )}

              {isExpanded &&
                isSemi &&
                childPlan &&
                (() => {
                  const childDisplayId =
                    childPlan.frontend_temp_id || childPlan.id;
                  const hasChildAdditiveError =
                    mrpAdditiveErrors[childDisplayId];

                  return (
                    <div className="bg-slate-50/70 p-5 md:p-7 border-t border-slate-200/70 w-full min-w-0">
                      <div className="mb-5 flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-200/70 pb-4 gap-3">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="text-xs bg-purple-50 text-purple-800 px-3.5 py-1.5 rounded-full font-bold tracking-wide border border-purple-200/80 flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-purple-500" />
                            子單據: {childPlan.mrp_id}
                          </span>
                          {hasChildAdditiveError && (
                            <span className="text-rose-700 text-xs tracking-wide font-bold bg-rose-50 px-3 py-1 rounded-full border border-rose-200">
                              ⚠️ 法規超標
                            </span>
                          )}
                        </div>
                        <div className="flex flex-nowrap items-center justify-end gap-2 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                          子配方細節展開
                        </div>
                      </div>

                      <MaterialAllocationList
                        itemId={childDisplayId}
                        mrpId={childPlan.mrp_id}
                        mrpPlans={mrpPlans}
                        allocations={allocations}
                        materials={materials}
                        boms={boms}
                        batches={batches}
                        expandedMaterials={expandedMaterials}
                        toggleMaterialExpanded={toggleMaterialExpanded}
                        handleBatchUsageSave={handleBatchUsageSave}
                        readyOnly={readyOnly}
                        handlePreviewOrder={handlePreviewOrder}
                        handlePrintOrder={handlePrintOrder}
                        handleConvertToProduction={handleConvertToProduction}
                        handleDeleteDraft={handleDeleteDraft}
                        isSubmitting={isSubmitting}
                        mrpAdditiveErrors={mrpAdditiveErrors}
                      />
                    </div>
                  );
                })()}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ==========================================
// Main Page Component
// ==========================================
const RequirementOrderPage = () => {
  const rowRefs = useRef({});
  const isAdmin = useAuthStore((state) => state.isAdmin());
  const [materials, setMaterials] = useState([]);
  const [boms, setBoms] = useState([]);
  const [batches, setBatches] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [mrpPlans, setMrpPlans] = useState([]);
  const [packageOrders, setPackageOrders] = useState([]);
  const [productRelations, setProductRelations] = useState([]); // 🌟 抓取產品包裝關聯表

  const [customerQuotes, setCustomerQuotes] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dailySequence, setDailySequence] = useState(1);
  const [coDailySequence, setCoDailySequence] = useState(1);

  const [activeMainTab, setActiveMainTab] = useState("create");
  const logisticsOptions = ["新竹物流", "黑貓宅急便", "嘉里物流"];

  const [vendorData, setVendorData] = useState({
    id: "",
    name: "",
    tax_id: "",
    phone: "",
    fax: "",
    address: "",
    contact: "",
    shippingDate: "",
    logisticsProvider: "",
    shouldImposeTax: true,
    needs_changeover_fee: false,
    needs_shipping_fee: false,
    notes: "",
  });
  const [changeoverFee, setChangeoverFee] = useState(false);
  const [shippingFee, setShippingFee] = useState(false);

  const createEmptyRow = (seq = 1) => ({
    id: `P${getTodayString()}${String(seq).padStart(3, "0")}`,
    product_id: "",
    product_code: "",
    product_name: "",
    profile_id: "",
    spec: "",
    quantity: "",
    unit: "",
    sales_unit_quantity: "1",
    sales_pack_unit: "包",
    sales_pack_quantity: "",
    outer_capacity: "",
    inner_capacity: "",
    unit_price: "",
    outer_pack_id: null,
    inner_pack_id: null,
  });

  const [formItems, setFormItems] = useState([createEmptyRow()]);
  const [documentNote, setDocumentNote] = useState("");
  const [packageOrderNote, setPackageOrderNote] = useState("");

  const calculatedTotals = useMemo(() => {
    let productTotal = 0;
    formItems.forEach((item) => {
      const q = Number(item.quantity) || 0;
      const p = Number(item.unit_price) || 0;
      productTotal += Math.round(q * p);
    });

    const effectiveChangeoverFee = vendorData.needs_changeover_fee
      ? Math.max(0, Number(changeoverFee) || 0)
      : 0;
    const effectiveShippingFee = vendorData.needs_shipping_fee
      ? Math.max(0, Number(shippingFee) || 0)
      : 0;

    const baseBeforeTax =
      effectiveChangeoverFee + effectiveShippingFee + productTotal;
    const taxMultiplier = vendorData.shouldImposeTax ? 1.05 : 1;
    const grandTotal = Math.round(baseBeforeTax * taxMultiplier);
    const taxAmount = vendorData.shouldImposeTax
      ? grandTotal - baseBeforeTax
      : 0;

    return {
      product_total: productTotal,
      changeover_fee: effectiveChangeoverFee,
      shipping_fee: effectiveShippingFee,
      total_amount: baseBeforeTax,
      tax_amount: taxAmount,
      grand_total: grandTotal,
    };
  }, [
    formItems,
    vendorData.shouldImposeTax,
    vendorData.needs_changeover_fee,
    vendorData.needs_shipping_fee,
    changeoverFee,
    shippingFee,
  ]);

  const [orderItems, setOrderItems] = useState([]);
  const [activeTabIds, setActiveTabIds] = useState({});
  const [allocations, setAllocations] = useState({});
  const [expandedMaterials, setExpandedMaterials] = useState([]);
  const [expandedMrpIds, setExpandedMrpIds] = useState([]);

  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [printData, setPrintData] = useState(null);

  const [dialog, setDialog] = useState({
    isOpen: false,
    type: "alert",
    status: "info",
    title: "",
    message: "",
    onConfirm: null,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingShortage, setIsGeneratingShortage] = useState(false);

  // 🌟 Tab UI 狀態管理
  const [activeFormTabs, setActiveFormTabs] = useState({});
  const [showDeliveryOnly, setShowDeliveryOnly] = useState(false);
  const [vendorHistory, setVendorHistory] = useState({
    records: [],
    loading: false,
  });

  const showAlert = (title, message, status = "info") =>
    setDialog({
      isOpen: true,
      type: "alert",
      status,
      title,
      message,
      onConfirm: null,
    });
  const showConfirm = (title, message, onConfirm) =>
    setDialog({
      isOpen: true,
      type: "confirm",
      status: "warning",
      title,
      message,
      onConfirm,
    });
  const closeDialog = () => setDialog((prev) => ({ ...prev, isOpen: false }));

  const [filterVendor, setFilterVendor] = useState("");
  const [filterProduct, setFilterProduct] = useState("");

  useEffect(() => {
    fetchData();
  }, []);

  // 🌟 自動根據客戶變更抓取歷史紀錄
  useEffect(() => {
    const fetchHistory = async () => {
      if (!vendorData.id) {
        setVendorHistory({ records: [], loading: false });
        return;
      }
      setVendorHistory((prev) => ({ ...prev, loading: true }));
      try {
        const res = await fetchWithAuth(
          `/api/vendors/${vendorData.id}/historical_records`,
        );
        if (res.ok) {
          const json = await res.json();
          // 確保以 json.data 的方式取得資料
          const data = json.data || [];
          setVendorHistory({ records: data, loading: false });
        } else {
          throw new Error("無法取得歷史紀錄");
        }
      } catch (err) {
        setVendorHistory((prev) => ({ ...prev, loading: false }));
        showAlert("錯誤", err.message, "error");
      }
    };
    fetchHistory();
  }, [vendorData.id]);

  // 點擊超連結回到 /requirement 後，自動切到「查看線上單據」、展開對應列並捲動定位
  useEffect(() => {
    if (loading || mrpPlans.length === 0) return;

    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const orderParam =
      params.get("order") ||
      params.get("mrp") ||
      (window.location.hash.startsWith("#mrp-")
        ? decodeURIComponent(window.location.hash.slice(5))
        : "");

    if (tabParam === "view" || orderParam) {
      setActiveMainTab("view");
    }

    if (!orderParam) return;

    // 支援直接傳入根單 mrp_id，或傳入子單 mrp_id（如 P20261202002-1）反查所屬根單
    const matchedPlan = mrpPlans.find(
      (p) =>
        String(p.mrp_id) === String(orderParam) ||
        String(p.id) === String(orderParam),
    );

    let targetRootPlan = null;
    if (matchedPlan) {
      if (!matchedPlan.parent_id) {
        targetRootPlan = matchedPlan;
      } else {
        let curr = matchedPlan;
        const guard = new Set([String(curr.mrp_id)]);
        while (curr && curr.parent_id) {
          const parent = mrpPlans.find(
            (p) => String(p.mrp_id) === String(curr.parent_id),
          );
          if (!parent || guard.has(String(parent.mrp_id))) break;
          guard.add(String(parent.mrp_id));
          curr = parent;
        }
        targetRootPlan = curr;
      }
    } else {
      // 若 orderParam 是 customer_orders 的 order_number（例如 CO20261202002）
      targetRootPlan = mrpPlans.find(
        (p) =>
          !p.parent_id &&
          Array.isArray(p.customer_orders) &&
          p.customer_orders.some(
            (co) => String(co.order_number) === String(orderParam),
          ),
      );
    }

    if (targetRootPlan) {
      setExpandedMrpIds((prev) =>
        prev.includes(targetRootPlan.id) ? prev : [...prev, targetRootPlan.id],
      );

      // 自動展開子單據對應的 SEMI 物料列
      const keysToExpand = new Set();
      const collectSemiKeys = (currPlan, visitedKeys = new Set()) => {
        if (!currPlan) return;
        const currKey = String(currPlan.mrp_id || currPlan.id);
        if (visitedKeys.has(currKey)) return;
        visitedKeys.add(currKey);

        const displayId = currPlan.frontend_temp_id || currPlan.id;
        const planAlloc = allocations[displayId];
        if (planAlloc && currPlan.mrp_id) {
          Object.entries(planAlloc).forEach(([matId, matData]) => {
            if (matId === "_base_qty" || matId === "_productId" || !matData)
              return;
            if (String(matData.type || "").toUpperCase() === "SEMI") {
              const hasChildPlan = mrpPlans.some(
                (p) =>
                  String(p.parent_id) === String(currPlan.mrp_id) &&
                  String(p.product_id) === String(matId),
              );
              if (hasChildPlan) {
                keysToExpand.add(`${displayId}-${matId}`);
              }
            }
          });
        }

        if (currPlan.mrp_id) {
          const children = mrpPlans.filter(
            (p) => String(p.parent_id) === String(currPlan.mrp_id),
          );
          children.forEach((child) => collectSemiKeys(child, visitedKeys));
        }
      };

      collectSemiKeys(targetRootPlan);

      if (keysToExpand.size > 0) {
        setExpandedMaterials((prev) =>
          Array.from(new Set([...prev, ...Array.from(keysToExpand)])),
        );
      }

      setTimeout(() => {
        const el = rowRefs.current[targetRootPlan.id];
        if (el && typeof el.scrollIntoView === "function") {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 75);
    }
  }, [loading, mrpPlans]);

  const getGeneratedSpec = (item) => {
    const cleanNumStr = (val) => {
      const n = Number(val);
      return isNaN(n) ? "0" : n.toString();
    };
    const outerUnit = item.unit || "箱";
    const innerUnit = item.sales_pack_unit || "包";
    const innerCap = cleanNumStr(item.inner_capacity);
    const packQty = cleanNumStr(item.sales_pack_quantity);
    const outerCap = cleanNumStr(item.outer_capacity);
    const hasInner =
      !!item.inner_pack_id ||
      (Number(item.inner_capacity) > 0 && Number(item.sales_pack_quantity) > 0);
    const hasOuter = !!item.outer_pack_id || Number(item.outer_capacity) > 0;
    if (!hasInner && !hasOuter) return "";
    if (hasInner) return `${innerCap}KG*${packQty}${innerUnit}/${outerUnit}`;
    else return `${outerCap}KG/${outerUnit}`;
  };

  const toggleMaterialExpanded = (key) =>
    setExpandedMaterials((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  const toggleMrpExpanded = (id) =>
    setExpandedMrpIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );

  const fetchData = async () => {
    setLoading(true);
    try {
      const [
        matRes,
        bomRes,
        batchRes,
        venRes,
        mrpRes,
        seqRes,
        coSeqRes,
        poRes,
        relRes, // 🌟 新增
      ] = await Promise.all([
        fetchWithAuth("/api/materials"),
        fetchWithAuth("/api/boms"),
        fetchWithAuth("/api/batches"),
        fetchWithAuth("/api/vendors"),
        fetchWithAuth("/api/mrp"),
        fetchWithAuth("/api/mrp/daily_sequence"),
        fetchWithAuth("/api/customer_orders/daily_sequence"),
        fetchWithAuth("/api/package_orders"),
        fetchWithAuth("/api/product_package_relations"),
      ]);
      if (
        !matRes.ok ||
        !bomRes.ok ||
        !batchRes.ok ||
        !venRes.ok ||
        !mrpRes.ok ||
        !seqRes.ok ||
        !coSeqRes.ok ||
        !poRes.ok ||
        !relRes.ok
      )
        throw new Error("資料載入失敗，請確認 API 狀態");

      const [
        matJson,
        bomJson,
        batchJson,
        venJson,
        mrpJson,
        seqJson,
        coSeqJson,
        poJson,
        relJson, // 🌟 新增
      ] = await Promise.all([
        matRes.json(),
        bomRes.json(),
        batchRes.json(),
        venRes.json(),
        mrpRes.json(),
        seqRes.json(),
        coSeqRes.json(),
        poRes.json(),
        relRes.json(), // 🌟 新增
      ]);
      const loadedMaterials = matJson.data || matJson.results || matJson || [];
      setMaterials(loadedMaterials);
      setBoms(bomJson.data || bomJson.results || bomJson || []);
      const rawBatches = batchJson.data || batchJson.results || batchJson || [];
      const activeBatches = (
        Array.isArray(rawBatches) ? rawBatches : []
      ).filter((b) => !isDisposedBatch(b));
      const validBatchIdSet = new Set(activeBatches.map((b) => String(b.id)));
      const validBatchNumberSet = new Set(
        activeBatches
          .map((b) => String(b.batch_number || "").trim())
          .filter(Boolean),
      );
      const keepNonDisposedBatchItem = (bItem) => {
        if (!bItem || isDisposedBatch(bItem)) return false;
        const matchId =
          bItem.id !== undefined &&
          bItem.id !== null &&
          validBatchIdSet.has(String(bItem.id));
        const matchNum =
          bItem.batch_number &&
          validBatchNumberSet.has(String(bItem.batch_number).trim());
        return matchId || matchNum;
      };
      setBatches(activeBatches);
      setVendors(venJson.data || venJson.results || venJson || []);
      setPackageOrders(poJson.data || poJson.results || poJson || []);
      setProductRelations(relJson.data || relJson.results || relJson || []); // 🌟 存入 state

      const remoteMrpRaw = mrpJson.data || mrpJson.results || mrpJson || [];
      const remoteMrp = (Array.isArray(remoteMrpRaw) ? remoteMrpRaw : []).map(
        (plan) => {
          if (!Array.isArray(plan.batch_inventory_info)) return plan;
          return {
            ...plan,
            batch_inventory_info: plan.batch_inventory_info.map((matItem) => {
              if (!matItem || typeof matItem !== "object") return matItem;
              return {
                ...matItem,
                batches: Array.isArray(matItem.batches)
                  ? matItem.batches.filter(keepNonDisposedBatchItem)
                  : [],
              };
            }),
          };
        },
      );
      setMrpPlans(remoteMrp);

      if (seqJson.data && seqJson.data.sequence) {
        setDailySequence(seqJson.data.sequence);
        setFormItems((prev) => {
          if (prev.length === 1 && !prev[0].product_id)
            return [createEmptyRow(seqJson.data.sequence)];
          return prev;
        });
      }
      if (coSeqJson.data && coSeqJson.data.sequence)
        setCoDailySequence(coSeqJson.data.sequence);

      let loadedAllocations = {};
      remoteMrp.forEach((plan) => {
        if (plan.batch_inventory_info) {
          try {
            const parsedInfo =
              typeof plan.batch_inventory_info === "string"
                ? JSON.parse(plan.batch_inventory_info)
                : plan.batch_inventory_info;
            let validAllocObj = {};
            if (Array.isArray(parsedInfo)) {
              validAllocObj = {
                _base_qty: parseFloat(plan.required_qty),
                _productId: plan.product_id,
              };
              parsedInfo.forEach((item) => {
                const mat = loadedMaterials.find(
                  (m) => m.code === item.code || m.name === item.materialName,
                );
                if (mat) {
                  validAllocObj[mat.id] = {
                    ...item,
                    batches: Array.isArray(item.batches)
                      ? item.batches.filter(keepNonDisposedBatchItem)
                      : [],
                  };
                }
              });
            } else {
              const isAllocData = (obj) =>
                obj &&
                typeof obj === "object" &&
                Object.values(obj).some((v) => v && v.batches);
              if (isAllocData(parsedInfo)) validAllocObj = parsedInfo;
              else {
                const firstKey = Object.keys(parsedInfo)[0];
                if (firstKey && isAllocData(parsedInfo[firstKey]))
                  validAllocObj = parsedInfo[firstKey];
              }
              Object.keys(validAllocObj).forEach((k) => {
                if (k === "_base_qty" || k === "_productId") return;
                const entry = validAllocObj[k];
                if (entry && Array.isArray(entry.batches)) {
                  validAllocObj[k] = {
                    ...entry,
                    batches: entry.batches.filter(keepNonDisposedBatchItem),
                  };
                }
              });
            }
            if (validAllocObj && !validAllocObj._base_qty) {
              validAllocObj._base_qty = parseFloat(plan.required_qty);
              validAllocObj._productId = plan.product_id;
            }
            const displayId = plan.frontend_temp_id || plan.id;
            if (
              Object.keys(validAllocObj).filter(
                (k) => k !== "_base_qty" && k !== "_productId",
              ).length > 0
            )
              loadedAllocations[displayId] = validAllocObj;
          } catch (e) {
            console.error("解析 batch_inventory_info 失敗", e);
          }
        }
      });
      setAllocations((prev) => ({ ...prev, ...loadedAllocations }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const readyProducts = useMemo(() => {
    return materials.filter(
      (m) =>
        m.type === "PRODUCT" &&
        (Boolean(m.is_in_house) ||
          customerQuotes.some(
            (q) => String(q.product_detail?.id) === String(m.id),
          )),
    );
  }, [materials, customerQuotes]);

  const handleDeleteDraft = (id) => {
    showConfirm("確認刪除", "確定刪除此單據嗎？", async () => {
      setIsSubmitting(true);
      try {
        const delRes = await fetchWithAuth(`/api/mrp/${id}`, {
          method: "DELETE",
        });
        if (!delRes.ok) throw new Error("刪除失敗");
        setAllocations((prev) => {
          const newAlloc = { ...prev };
          delete newAlloc[id];
          return newAlloc;
        });
        closeDialog();
        fetchData();
      } catch (err) {
        showAlert("錯誤", err.message, "error");
      } finally {
        showAlert("成功", "已刪除該單據", "info");
        setIsSubmitting(false);
      }
    });
  };

  const handleSelectVendor = async (v) => {
    setVendorData({
      id: v.id,
      name: v.name,
      code: v.code,
      tax_id: v.tax_id || "",
      phone: v.phone || "",
      fax: v.fax || "",
      address: v.address || "",
      contact: v.contact_person || "",
      shouldImposeTax: v.should_impose_tax,
      needs_changeover_fee: Boolean(v.needs_changeover_fee),
      needs_shipping_fee: Boolean(v.needs_shipping_fee),
      shippingDate: vendorData.shippingDate,
      logisticsProvider: vendorData.logisticsProvider,
      notes: vendorData.notes,
    });
    setChangeoverFee(false);
    setShippingFee(false);
    setCustomerQuotes([]);
    setFormItems([createEmptyRow(dailySequence)]);
    setActiveFormTabs({});

    try {
      const res = await fetchWithAuth(
        `/api/quotations?customer=${v.id}&status=CONFIRMED`,
      );
      if (res.ok) {
        const json = await res.json();
        const quotes = json.data || [];
        const allItems = quotes.flatMap((q) =>
          (q.items || []).map((item) => ({
            ...item,
            quotation_id: q.id,
          })),
        );
        setCustomerQuotes(allItems);
      }
    } catch (e) {
      console.error("無法載入客戶報價", e);
    }
  };

  const handleAddRow = () => {
    const nextSeq = dailySequence + 1;
    setDailySequence(nextSeq);
    setFormItems((prev) => [...prev, createEmptyRow(nextSeq)]);
  };
  const handleRemoveRow = (id) => {
    setFormItems((prev) => prev.filter((item) => item.id !== id));
    setActiveFormTabs((prev) => {
      const newTabs = { ...prev };
      delete newTabs[id];
      return newTabs;
    });
  };

  const handleItemChange = (id, field, value) =>
    setFormItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );

  const handleSelectProduct = (rowId, product) => {
    setFormItems((prev) =>
      prev.map((item) =>
        item.id === rowId
          ? {
              ...item,
              product_id: product.id,
              product_code: product.code || "",
              product_name: product.name || "",
              profile_id: "",
              spec: "",
              unit: "",
              unit_price: "",
              sales_unit_quantity: "1",
              sales_pack_unit: "包",
              sales_pack_quantity: "",
              outer_capacity: "",
              inner_capacity: "",
              outer_pack_id: null,
              inner_pack_id: null,
            }
          : item,
      ),
    );
  };

  const handleSelectProfile = (rowId, quoteItemId) => {
    setFormItems((prev) =>
      prev.map((item) => {
        if (item.id !== rowId) return item;
        const product = materials.find(
          (m) => String(m.id) === String(item.product_id),
        );
        if (!product) return item;

        if (!quoteItemId) {
          return {
            ...item,
            profile_id: "",
            spec: "",
            unit: "",
            unit_price: "",
            sales_unit_quantity: "1",
            sales_pack_unit: "包",
            sales_pack_quantity: "",
            outer_pack_id: null,
            inner_pack_id: null,
            outer_capacity: "",
            inner_capacity: "",
          };
        }

        const quoteItem = customerQuotes.find(
          (q) => String(q.id) === String(quoteItemId),
        );

        const matchedRel = productRelations.find(
          (r) =>
            String(r.product) === String(item.product_id) &&
            r.is_active !== false,
        );
        const targetPo = matchedRel
          ? packageOrders.find(
              (p) => String(p.id) === String(matchedRel.package_order),
            )
          : packageOrders.find((p) => String(p.id) === String(quoteItemId));

        if (!quoteItem && !targetPo) return item;

        const pkgList = Array.isArray(targetPo?.packaging_info)
          ? targetPo.packaging_info
          : [];
        const outerPkg = pkgList.find((p) => p.layer === "outer");
        const innerPkg = pkgList.find((p) => p.layer === "inner");

        const outId =
          quoteItem?.outer_pack ||
          outerPkg?.material_id ||
          targetPo?.outer_pack ||
          null;
        const inId =
          quoteItem?.inner_pack ||
          innerPkg?.material_id ||
          targetPo?.inner_pack ||
          null;
        const outMat = materials.find((m) => String(m.id) === String(outId));
        const inMat = materials.find((m) => String(m.id) === String(inId));

        return {
          ...item,
          profile_id: String(quoteItemId),
          spec: quoteItem?.spec || targetPo?.spec || "",
          unit:
            quoteItem?.sales_unit ||
            targetPo?.sales_unit ||
            product.unit ||
            "箱",
          unit_price: quoteItem?.final_price_per_kg
            ? String(quoteItem.final_price_per_kg)
            : "",
          sales_unit_quantity: quoteItem?.sales_unit_quantity
            ? String(quoteItem.sales_unit_quantity)
            : targetPo?.sales_unit_quantity
              ? String(targetPo.sales_unit_quantity)
              : "1",
          sales_pack_unit:
            quoteItem?.sales_pack_unit || targetPo?.sales_pack_unit || "包",
          sales_pack_quantity: quoteItem?.sales_pack_quantity
            ? String(quoteItem.sales_pack_quantity)
            : targetPo?.sales_pack_quantity
              ? String(targetPo.sales_pack_quantity)
              : "10",
          outer_pack_id: outId,
          inner_pack_id: inId,
          outer_capacity: outMat?.pack_capacity
            ? String(outMat.pack_capacity)
            : "10",
          inner_capacity: inMat?.pack_capacity
            ? String(inMat.pack_capacity)
            : "1",
        };
      }),
    );
  };

  useEffect(() => {
    let newOrderItems = [];
    const newActiveTabIds = {};
    let hasCapacityError = false;

    for (const fItem of formItems) {
      if (!fItem.product_id || Number(fItem.quantity) <= 0) continue;
      const product = materials.find(
        (m) => String(m.id) === String(fItem.product_id),
      );
      if (!product) continue;

      const orderQtyF = toFraction(fItem.quantity);
      let totalWeightFrac = { n: 0n, d: 1n };

      if (fItem.inner_pack_id) {
        const packQtyF = toFraction(fItem.sales_pack_quantity || "1");
        const innerCapF = toFraction(fItem.inner_capacity || "1");
        totalWeightFrac = mulFrac(mulFrac(orderQtyF, packQtyF), innerCapF);
      } else {
        const outerCapF = toFraction(fItem.outer_capacity || "1");
        totalWeightFrac = mulFrac(orderQtyF, outerCapF);
      }

      const motherId = fItem.id;
      const generatedItems = [];
      let childDraftSeq = 1;

      const buildDrafts = (
        matId,
        currentQtyFrac,
        currentDraftId,
        parentDraftId = null,
      ) => {
        const mat = materials.find((m) => String(m.id) === String(matId));
        if (!mat) return;
        const children = boms.filter(
          (b) => String(b.parent?.id) === String(matId),
        );

        let currentRemark = "";
        if (parentDraftId) {
          const parentItem = generatedItems.find(
            (gi) => gi.id === parentDraftId,
          );
          if (parentItem) {
            const relatedBom = boms.find(
              (b) =>
                String(b.parent?.id) === String(parentItem.productId) &&
                String(b.child?.id) === String(matId),
            );
            if (relatedBom) currentRemark = relatedBom.remark || "";
          }
        }

        generatedItems.push({
          id: currentDraftId,
          parentDraftId: parentDraftId,
          productId: mat.id,
          name: mat.name,
          type: mat.type,
          qty: fracToNumber(currentQtyFrac),
          _qtyFrac: currentQtyFrac,
          unit: "KG",
          productCode: mat.code,
          remark: currentRemark,
        });

        children.forEach((c) => {
          const childMat = c.child;
          if (
            childMat &&
            (childMat.type === "SEMI" || childMat.type === "PRODUCT")
          ) {
            const baseQtyF = toFraction(c.base_quantity || "1");
            const reqQtyF = toFraction(c.quantity_required || "0");
            const ratioF = divFrac(reqQtyF, baseQtyF);
            const childQtyFrac = mulFrac(currentQtyFrac, ratioF);

            const childDraftId = `${motherId}-${childDraftSeq++}`;
            buildDrafts(
              childMat.id,
              childQtyFrac,
              childDraftId,
              currentDraftId,
            );
          }
        });
      };

      buildDrafts(fItem.product_id, totalWeightFrac, motherId, null);

      // 🌟 使用 product_package_relations 反查
      let targetPo = null;
      const matchedRel = productRelations.find(
        (r) => String(r.product) === String(fItem.product_id),
      );
      if (matchedRel) {
        targetPo = packageOrders.find(
          (p) => String(p.id) === String(matchedRel.package_order),
        );
      }

      if (
        targetPo &&
        targetPo.packaging_info &&
        targetPo.packaging_info.length > 0
      ) {
        generatedItems.push({
          id: `${motherId}-${childDraftSeq++}`,
          parentDraftId: motherId,
          productId: fItem.product_id,
          name: "",
          type: "PACKAGING",
          qty: Number(fItem.quantity) || 0,
          _qtyFrac: toFraction(fItem.quantity),
          unit: fItem.unit,
          productCode: fItem.product_code,
          remark: "包裝耗材",
          isPackagingNode: true,
          packaging_info: targetPo.packaging_info,
          outer_pack_id: fItem.outer_pack_id,
          inner_pack_id: fItem.inner_pack_id,
        });
      }

      newOrderItems = [...newOrderItems, ...generatedItems];

      if (generatedItems.length > 0)
        newActiveTabIds[fItem.id] = generatedItems[0].id;
    }

    if (hasCapacityError) {
      setOrderItems([]);
      setActiveTabIds({});
      return;
    }

    setOrderItems(newOrderItems);
    setActiveTabIds((prev) => {
      const updated = { ...prev };
      Object.keys(newActiveTabIds).forEach((rowId) => {
        if (
          !updated[rowId] ||
          !newOrderItems.find((i) => i.id === updated[rowId])
        )
          updated[rowId] = newActiveTabIds[rowId];
      });
      return updated;
    });
  }, [formItems, materials, boms, packageOrders, productRelations]);

  useEffect(() => {
    if (orderItems.length === 0 && mrpPlans.length === 0) return;

    const newAllocations = { ...allocations };
    const activeBatches = batches.filter((b) => !isDisposedBatch(b));
    const allowedBatchIdSet = new Set(activeBatches.map((b) => String(b.id)));
    const allowedBatchNumberSet = new Set(
      activeBatches
        .map((b) => String(b.batch_number || "").trim())
        .filter(Boolean),
    );
    const isAllowedEntry = (bObj) => {
      if (!bObj || isDisposedBatch(bObj)) return false;
      const matchId =
        bObj.id !== undefined &&
        bObj.id !== null &&
        allowedBatchIdSet.has(String(bObj.id));
      const matchNum =
        bObj.batch_number &&
        allowedBatchNumberSet.has(String(bObj.batch_number).trim());
      return matchId || matchNum;
    };

    const globalVirtualBatches = activeBatches.map((b) => ({
      ...b,
      remaining_qty: parseFloat(b.remaining_qty),
    }));

    const applyAllocation = (item, isNewOrder) => {
      const uniqueId = item.id;
      const productId = isNewOrder ? item.productId : item.product_id;
      const qtyValueF = isNewOrder
        ? item._qtyFrac
        : toFraction(item.required_qty);

      if (newAllocations[uniqueId]) {
        const currentAlloc = { ...newAllocations[uniqueId] };
        if (
          currentAlloc._base_qty !== fracToNumber(qtyValueF) ||
          currentAlloc._productId !== productId
        ) {
          delete newAllocations[uniqueId];
        } else {
          Object.keys(currentAlloc).forEach((matIdStr) => {
            if (matIdStr === "_base_qty" || matIdStr === "_productId") return;
            const matData = { ...currentAlloc[matIdStr] };
            let matBatches = [...(matData.batches || [])].filter(
              isAllowedEntry,
            );

            matBatches.forEach((bUsed, idx) => {
              const batchIdx = globalVirtualBatches.findIndex(
                (gb) => String(gb.id) === String(bUsed.id),
              );
              if (batchIdx !== -1) {
                const usedAmount = parseFloat(bUsed.used) || 0;
                const currentGlobalRemaining =
                  globalVirtualBatches[batchIdx].remaining_qty;
                const actualAvailable = Math.max(
                  currentGlobalRemaining,
                  usedAmount,
                );
                matBatches[idx] = { ...bUsed, available: actualAvailable };
                globalVirtualBatches[batchIdx].remaining_qty -= usedAmount;
              }
            });

            const existingBatchIds = matBatches.map((b) => String(b.id));
            const freedBatches = globalVirtualBatches
              .filter(
                (gb) =>
                  String(gb.material) === String(matIdStr) &&
                  gb.remaining_qty > 0 &&
                  !existingBatchIds.includes(String(gb.id)),
              )
              .sort(
                (a, b) => new Date(a.received_date) - new Date(b.received_date),
              );

            freedBatches.forEach((fb) => {
              matBatches.push({
                id: fb.id,
                batch_number: fb.batch_number,
                received_date: fb.received_date,
                available: fb.remaining_qty,
                used: "",
              });
            });
            matBatches.sort((a, b) => {
              if (!a.received_date) return 1;
              if (!b.received_date) return -1;
              return new Date(a.received_date) - new Date(b.received_date);
            });
            matData.batches = matBatches;
            currentAlloc[matIdStr] = matData;
          });

          newAllocations[uniqueId] = currentAlloc;
          return;
        }
      }

      const itemReqs = {};

      if (isNewOrder && item.isPackagingNode) {
        item.packaging_info.forEach((pkg) => {
          let targetMatId = pkg.material_id;

          if (pkg.layer === "outer" && item.outer_pack_id) {
            targetMatId = item.outer_pack_id;
          }
          if (pkg.layer === "inner" && item.inner_pack_id) {
            targetMatId = item.inner_pack_id;
          }

          const reqQty = (Number(item.qty) || 0) * (Number(pkg.qty) || 1);

          itemReqs[targetMatId] = {
            qtyFrac: toFraction(reqQty),
            remark:
              pkg.layer === "outer"
                ? "外箱"
                : pkg.layer === "inner"
                  ? "內裝"
                  : "其他包材",
            sequence_num: "",
          };
        });
      } else {
        const directChildren = boms.filter(
          (b) => String(b.parent?.id) === String(productId),
        );

        if (directChildren.length === 0) {
          itemReqs[productId] = {
            qtyFrac: qtyValueF,
            remark: "",
            sequence_num: "",
          };
        } else {
          directChildren.forEach((c) => {
            const childMat = c.child;
            if (childMat) {
              const baseQtyF = toFraction(c.base_quantity || "1");
              const reqQtyF = toFraction(c.quantity_required || "0");
              const ratioF = divFrac(reqQtyF, baseQtyF);
              const reqF = mulFrac(qtyValueF, ratioF);

              if (!itemReqs[childMat.id]) {
                itemReqs[childMat.id] = {
                  qtyFrac: { n: 0n, d: 1n },
                  remark: c.remark || "",
                  sequence_num: c.sequence_num || "",
                };
              }
              itemReqs[childMat.id].qtyFrac = addFrac(
                itemReqs[childMat.id].qtyFrac,
                reqF,
              );
            }
          });
        }
      }

      const itemAlloc = {
        _base_qty: fracToNumber(qtyValueF),
        _productId: productId,
      };

      Object.keys(itemReqs).forEach((matIdStr) => {
        const matInfo = materials.find(
          (m) => String(m.id) === String(matIdStr),
        );
        const isPack =
          matInfo?.type === "PACK" ||
          matInfo?.type === "OTHER" ||
          matInfo?.type === "STICKER";

        const exactRequiredQty = fracToNumber(itemReqs[matIdStr].qtyFrac);
        let requiredQty = roundToDisplay(exactRequiredQty, matInfo?.type);

        let remark = itemReqs[matIdStr].remark;
        if (isPack) requiredQty = Math.ceil(requiredQty);

        const availableBatches = globalVirtualBatches
          .filter(
            (b) =>
              String(b.material) === String(matIdStr) && b.remaining_qty > 0,
          )
          .sort(
            (a, b) => new Date(a.received_date) - new Date(b.received_date),
          );

        let remainingToFulfill = requiredQty;
        const batchAllocations = availableBatches
          .map((b) => {
            let used = 0;
            if (remainingToFulfill > 0) {
              used = Math.min(b.remaining_qty, remainingToFulfill);
              if (isPack) used = Math.ceil(used);
              remainingToFulfill -= used;
              globalVirtualBatches.find((gb) => gb.id === b.id).remaining_qty -=
                used;
            }
            return {
              id: b.id,
              batch_number: b.batch_number,
              received_date: b.received_date,
              available: b.remaining_qty + used,
              used:
                used === 0
                  ? ""
                  : isPack
                    ? Math.ceil(used).toString()
                    : roundToDisplay(used, matInfo?.type).toString(),
            };
          })
          .filter((b) => b.available > 0);

        itemAlloc[matIdStr] = {
          materialName: matInfo?.name || "未知物料",
          unit: matInfo?.unit || "",
          type: matInfo?.type || "",
          code: matInfo?.code || "",
          requiredQty,
          maxQty: requiredQty * USEAGE_THRESHOLD,
          batches: batchAllocations,
          isShortage: remainingToFulfill > 0.0001,
          remark: remark,
          sequence_num: itemReqs[matIdStr].sequence_num || "",
        };
      });

      newAllocations[uniqueId] = itemAlloc;
    };

    const sortedDrafts = [...mrpPlans].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at),
    );
    sortedDrafts.forEach((d) => applyAllocation(d, false));
    orderItems.forEach((item) => applyAllocation(item, true));

    setAllocations(newAllocations);
  }, [orderItems, mrpPlans, boms, materials, batches]);

  // ==========================================
  // 🌟 彙整目前所有批號缺料物料並一鍵產出缺料清單
  // ==========================================
  const collectedShortageItems = useMemo(() => {
    const summaryMap = {};

    const scanAllocObject = (
      allocObj,
      sourceMrpId = null,
      customerOrderId = null,
    ) => {
      if (!allocObj || typeof allocObj !== "object") return;
      Object.entries(allocObj).forEach(([matId, matData]) => {
        if (matId === "_base_qty" || matId === "_productId" || !matData) return;
        if (String(matData.type || "").toUpperCase() === "SEMI") return;

        const requiredQty = Number(matData.requiredQty) || 0;
        const allocatedQty = Array.isArray(matData.batches)
          ? matData.batches
              .filter((b) => !isDisposedBatch(b))
              .reduce((sum, b) => sum + (parseFloat(b.used) || 0), 0)
          : 0;
        const shortfall = Math.max(0, requiredQty - allocatedQty);
        const isShort = Boolean(matData.isShortage) || shortfall > 0.0001;

        if (!isShort) return;

        const matInfo = materials.find((m) => String(m.id) === String(matId));
        const resolvedMatId = matInfo ? matInfo.id : Number(matId) || matId;
        const key = String(resolvedMatId);
        const shortageQtyVal =
          shortfall > 0.0001
            ? roundToDisplay(shortfall, matData.type)
            : requiredQty;

        if (!summaryMap[key]) {
          summaryMap[key] = {
            material_id: resolvedMatId,
            material_code: matInfo?.code || matData.code || "",
            material_name: matInfo?.name || matData.materialName || "未知物料",
            required_qty: roundToDisplay(requiredQty, matData.type),
            allocated_qty: roundToDisplay(allocatedQty, matData.type),
            shortage_qty: shortageQtyVal,
            unit: matData.unit || matInfo?.unit || "KG",
            remark: matData.remark || "",
          };
        } else {
          summaryMap[key].required_qty = roundToDisplay(
            Number(summaryMap[key].required_qty) + requiredQty,
            matData.type,
          );
          summaryMap[key].allocated_qty = roundToDisplay(
            Number(summaryMap[key].allocated_qty) + allocatedQty,
            matData.type,
          );
          summaryMap[key].shortage_qty = roundToDisplay(
            Number(summaryMap[key].shortage_qty) + Number(shortageQtyVal),
            matData.type,
          );
        }
      });
    };

    const candidateIds = new Set();
    orderItems.forEach((oi) => candidateIds.add(oi.id));
    mrpPlans.forEach((plan) => {
      if (String(plan.status || "").toUpperCase() === "PENDING") {
        candidateIds.add(plan.frontend_temp_id || plan.id);
      }
    });

    candidateIds.forEach((idKey) => {
      if (allocations[idKey]) {
        scanAllocObject(allocations[idKey]);
      }
    });

    return Object.values(summaryMap).filter(
      (item) => Number(item.shortage_qty) > 0,
    );
  }, [allocations, orderItems, mrpPlans, materials]);

  const handleGenerateShortageList = async () => {
    if (collectedShortageItems.length === 0) {
      showAlert("提示", "目前沒有任何批號缺料，無需產出缺料清單。", "info");
      return;
    }

    setIsGeneratingShortage(true);
    try {
      const firstPendingPlan = mrpPlans.find(
        (p) => String(p.status || "").toUpperCase() === "PENDING",
      );
      const firstCo =
        firstPendingPlan &&
        Array.isArray(firstPendingPlan.customer_orders) &&
        firstPendingPlan.customer_orders.length > 0
          ? firstPendingPlan.customer_orders[0]
          : null;

      const payload = {
        shortage_date: getTodayString(true),
        source_mrp: firstPendingPlan ? firstPendingPlan.id : null,
        customer_order: firstCo ? firstCo.id : null,
        status: "PENDING",
        remark: vendorData.name
          ? `客戶訂購單缺料盤點 (${vendorData.name})`
          : "客戶訂購單每日缺料盤點清單",
        items: collectedShortageItems.map((it) => ({
          material_id: it.material_id,
          required_qty: it.required_qty,
          allocated_qty: it.allocated_qty,
          shortage_qty: it.shortage_qty,
          unit: it.unit,
          remark: it.remark,
        })),
      };

      const res = await fetchWithAuth("/api/shortage_lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.message || "產出缺料清單失敗");
      }

      showAlert(
        "成功",
        `已產出今日缺料清單（共 ${collectedShortageItems.length} 項缺料物料），可前往物料請購單頁面進行盤點與勾選轉請購。`,
        "success",
      );
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    } finally {
      setIsGeneratingShortage(false);
    }
  };

  const handleBatchUsageSave = async (orderId, matId, batchId, newVal) => {
    showConfirm("確認更新", "是否確認更新此批號的庫存用量？", async () => {
      closeDialog();
      const orderAlloc = { ...allocations[orderId] };
      if (!orderAlloc) return;
      const matData = { ...orderAlloc[matId] };
      const batchIndex = matData.batches.findIndex(
        (b) => String(b.id) === String(batchId),
      );

      if (batchIndex !== -1) {
        const newBatches = [...matData.batches];
        newBatches[batchIndex] = { ...newBatches[batchIndex], used: newVal };
        matData.batches = newBatches;
        const totalAllocated = newBatches.reduce(
          (sum, b) => sum + (parseFloat(b.used) || 0),
          0,
        );
        matData.isShortage = totalAllocated < matData.requiredQty - 0.0001;
      }

      orderAlloc[matId] = matData;
      setAllocations((prev) => ({ ...prev, [orderId]: orderAlloc }));

      const isDraft = mrpPlans.some(
        (p) =>
          String(p.id) === String(orderId) ||
          String(p.frontend_temp_id) === String(orderId),
      );

      if (isDraft) {
        try {
          const cleanBatchInfo = { ...orderAlloc };
          delete cleanBatchInfo._base_qty;
          delete cleanBatchInfo._productId;
          const payloadArray = Object.values(cleanBatchInfo);

          const res = await fetchWithAuth(`/api/mrp/${orderId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ batch_inventory_info: payloadArray }),
          });

          if (res.ok) {
            showAlert("成功", "已成功更新批號用量", "success");
            fetchData();
          } else throw new Error("更新草稿失敗");
        } catch (err) {
          showAlert("錯誤", err.message, "error");
        }
      } else {
        showAlert("成功", "已成功更新批號用量", "success");
        setBatches((prev) => [...prev]);
      }
    });
  };

  const mrpAdditiveErrors = useMemo(() => {
    const errors = {};
    Object.keys(allocations).forEach((orderId) => {
      const alloc = allocations[orderId];
      if (!alloc || !alloc._base_qty) return;
      const baseQty = alloc._base_qty;
      const additiveSummary = {};

      Object.keys(alloc).forEach((matId) => {
        if (matId === "_base_qty" || matId === "_productId") return;
        const matInfo = materials.find((m) => String(m.id) === String(matId));
        if (!matInfo) return;

        const totalUsed = (alloc[matId].batches || [])
          .filter((b) => !isDisposedBatch(b))
          .reduce((sum, b) => sum + (parseFloat(b.used) || 0), 0);
        if (totalUsed <= 0) return;

        if (matInfo.is_additive && matInfo.legal_limit_percent) {
          if (!additiveSummary[matId])
            additiveSummary[matId] = {
              limit: parseFloat(matInfo.legal_limit_percent),
              totalUsed: 0,
            };
          additiveSummary[matId].totalUsed += totalUsed;
        } else if (matInfo.type === "SEMI" || matInfo.type === "PRODUCT") {
          const embedded = getContainedAdditives(matId, boms, materials, {
            n: 1n,
            d: 1n,
          });
          Object.values(embedded).forEach((ea) => {
            const contributedQty = totalUsed * ea.qty;
            if (!additiveSummary[ea.id])
              additiveSummary[ea.id] = {
                limit: parseFloat(ea.legal_limit_percent),
                totalUsed: 0,
              };
            additiveSummary[ea.id].totalUsed += contributedQty;
          });
        }
      });

      let hasError = false;
      Object.values(additiveSummary).forEach((add) => {
        const usagePercent = (add.totalUsed / baseQty) * 100;
        if (usagePercent > add.limit) hasError = true;
      });
      errors[orderId] = hasError;
    });
    return errors;
  }, [allocations, materials, boms]);

  const hasAnyAdditiveErrorInDraft = orderItems.some(
    (item) => mrpAdditiveErrors[item.id],
  );

  const handleOpenPreview = () => {
    const sheets = [];
    let currentCoSeq = coDailySequence;

    const validFormItems = formItems.filter((i) => i.product_id);

    validFormItems.forEach((item) => {
      const orderNo = `CO${getTodayString()}${currentCoSeq.toString().padStart(3, "0")}`;
      currentCoSeq++;

      const mainItem = {
        seq: 1,
        product_code: item.product_code,
        product_name: item.product_name,
        spec: item.profile_id === "custom" ? getGeneratedSpec(item) : item.spec,
        quantity: item.quantity,
        unit: item.unit,
        unit_price: item.unit_price,
        subtotal: Math.round(
          Number(item.quantity || 0) * Number(item.unit_price || 0),
        ),
      };

      const packItems = [];
      let pSeq = 1;

      const packNode = orderItems.find(
        (i) => i.parentDraftId === item.id && i.type === "PACKAGING",
      );
      const packAllocNode =
        packNode && allocations[packNode.id] ? allocations[packNode.id] : {};
      const packIdx = packNode ? packNode.id.split("-").pop() : "1";

      const quoteItem = customerQuotes.find(
        (q) => String(q.id) === String(item.profile_id),
      );

      if (quoteItem) {
        let po = null;
        // 🌟 使用關聯表反查 PO
        const matchedRel = productRelations.find(
          (r) => String(r.product) === String(item.product_id),
        );
        if (matchedRel) {
          po = packageOrders.find(
            (p) => String(p.id) === String(matchedRel.package_order),
          );
        }

        if (po && po.packaging_info) {
          po.packaging_info.forEach((pkg) => {
            let matId = pkg.material_id;
            if (pkg.layer === "outer" && item.outer_pack_id)
              matId = item.outer_pack_id;
            if (pkg.layer === "inner" && item.inner_pack_id)
              matId = item.inner_pack_id;

            const mat = materials.find((m) => String(m.id) === String(matId));
            if (mat && ["PACK", "STICKER", "OTHER"].includes(mat.type)) {
              let unitToUse = mat.unit;
              if (pkg.layer === "outer" && po.sales_unit)
                unitToUse = po.sales_unit;
              if (pkg.layer === "inner" && po.sales_pack_unit)
                unitToUse = po.sales_pack_unit;

              let remarkStr = "";
              const matAlloc = packAllocNode[mat.id];
              if (matAlloc && matAlloc.batches) {
                remarkStr = generateBatchRemark(matAlloc.batches, mat.unit);
              }

              packItems.push({
                seq: pSeq++,
                product_code: mat.code,
                product_name: mat.name,
                spec: "",
                quantity: Number(item.quantity || 0) * (Number(pkg.qty) || 1),
                unit: unitToUse,
                unit_price: null,
                subtotal: null,
                remark: remarkStr,
              });
            }
          });
        }
      }

      const baseSheetInfo = {
        order_date: getTodayString(true),
        delivery_date: vendorData.shippingDate,
        customer: {
          name: vendorData.name,
          code: vendorData.code,
          tax_id: vendorData.tax_id,
          should_impose_tax: vendorData.shouldImposeTax,
          phone: vendorData.phone,
          fax: vendorData.fax,
          address: vendorData.address,
          contact: vendorData.contact,
        },
        logistics: {
          provider: vendorData.logisticsProvider,
          notes: vendorData.notes,
        },
      };
      const tax = vendorData.shouldImposeTax
        ? Math.round(mainItem.subtotal * 0.05)
        : 0;
      sheets.push({
        ...baseSheetInfo,
        isPackaging: false,
        order_number: `${orderNo} (預覽)`,
        items: [mainItem],
        totals: {
          total_amount: mainItem.subtotal,
          tax_amount: tax,
          grand_total: mainItem.subtotal + tax,
          document_note: documentNote,
        },
      });

      if (packItems.length > 0) {
        sheets.push({
          ...baseSheetInfo,
          isPackaging: true,
          order_number: `${orderNo}-${packIdx} (預覽)`,
          items: packItems,
          totals: {
            total_amount: 0,
            tax_amount: 0,
            grand_total: 0,
            document_note: documentNote,
          },
        });
      }
    });

    setPreviewData({ isPreview: true, sheets });
    setIsPreviewModalOpen(true);
  };

  const handleConfirmSaveOrder = async () => {
    setIsPreviewModalOpen(false);
    setIsSubmitting(true);
    try {
      const itemMap = {};
      orderItems.forEach((item) => {
        if (item.type === "PACKAGING") return;

        const cleanBatchInfo = { ...(allocations[item.id] || {}) };
        delete cleanBatchInfo._base_qty;
        delete cleanBatchInfo._productId;

        const cleanItem = { ...item };
        delete cleanItem._qtyFrac;

        itemMap[item.id] = {
          ...cleanItem,
          batch_inventory_info: cleanBatchInfo,
          children_mrp: [],
        };
      });

      const rootItems = [];
      orderItems.forEach((item) => {
        if (item.type === "PACKAGING") return;

        if (!item.parentDraftId) {
          const rootItem = itemMap[item.id];
          rootItems.push(rootItem);

          const fItem = formItems.find((f) => f.id === item.id);
          if (fItem) {
            // 🌟 修正 BUG：正確找到 PACKAGING 節點並抓取其分配資料
            const packNode = orderItems.find(
              (i) => i.parentDraftId === fItem.id && i.type === "PACKAGING",
            );
            const packAllocNode =
              packNode && allocations[packNode.id]
                ? allocations[packNode.id]
                : {};
            const combinedBatchInfo = {};

            let po = null;
            // 🌟 使用關聯表反查 PO
            const matchedRel = productRelations.find(
              (r) => String(r.product) === String(fItem.product_id),
            );
            if (matchedRel) {
              po = packageOrders.find(
                (p) => String(p.id) === String(matchedRel.package_order),
              );
            }

            if (po && po.packaging_info) {
              po.packaging_info.forEach((pkg) => {
                let targetMatId = pkg.material_id;
                if (pkg.layer === "outer" && fItem.outer_pack_id) {
                  targetMatId = fItem.outer_pack_id;
                }
                if (pkg.layer === "inner" && fItem.inner_pack_id) {
                  targetMatId = fItem.inner_pack_id;
                }

                if (packAllocNode[targetMatId]) {
                  combinedBatchInfo[targetMatId] = {
                    ...packAllocNode[targetMatId],
                    is_pack: 1,
                  };
                }
              });
            }

            if (Object.keys(combinedBatchInfo).length > 0) {
              let maxSuffix = 0;
              orderItems.forEach((i) => {
                if (i.id.startsWith(`${fItem.id}-`) && i.type !== "PACKAGING") {
                  const parts = i.id.split("-");
                  const suffix = parseInt(parts[parts.length - 1], 10);
                  if (!isNaN(suffix) && suffix > maxSuffix) maxSuffix = suffix;
                }
              });

              rootItem.children_mrp.push({
                id: `${fItem.id}-${maxSuffix + 1}`,
                productId: fItem.product_id,
                qty: Number(fItem.quantity) || 0,
                batch_inventory_info: combinedBatchInfo,
                children_mrp: [],
              });
            }
          }
        } else {
          const parentId = item.parentDraftId;
          if (itemMap[parentId])
            itemMap[parentId].children_mrp.push(itemMap[item.id]);
          else rootItems.push(itemMap[item.id]);
        }
      });

      const payload = {
        vendor_data: {
          ...vendorData,
          tax_id: (vendorData.tax_id || "").trim(),
          changeover_fee: calculatedTotals.changeover_fee,
          shipping_fee: calculatedTotals.shipping_fee,
          package_order_note: (packageOrderNote || "").trim(),
        },
        parent_mrp_payload: rootItems,
      };
      let createdParents = [];
      if (rootItems.length > 0) {
        const mrpRes = await fetchWithAuth("/api/mrp/bulk_create_drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!mrpRes.ok) throw new Error("MRP 建立失敗");
        const data = await mrpRes.json();
        createdParents = data?.data?.filter((d) => !d.parent_id) || [];
      }

      let startingCOSeq = coDailySequence;
      const submissionBatchId = Date.now().toString();

      for (const item of formItems) {
        const matchedMrp = createdParents.find(
          (p) => String(p.product_id) === String(item.product_id),
        );
        if (!matchedMrp) {
          showAlert("錯誤", "無效的客戶訂購單", "warning");
          break;
        }
        const order_number = `CO${getTodayString()}${startingCOSeq.toString().padStart(3, "0")}`;

        const quoteItem = customerQuotes.find(
          (q) => String(q.id) === String(item.profile_id),
        );
        const sourceQuotationId = quoteItem ? quoteItem.quotation_id : null;
        const outId = quoteItem ? quoteItem.outer_pack : null;
        const inId = quoteItem ? quoteItem.inner_pack : null;

        const coPayload = {
          order_number: order_number,
          order_date: getTodayString(true),
          delivery_date: vendorData.shippingDate,
          customer_info: {
            name: vendorData.name,
            code: vendorData.code,
            tax_id: vendorData.tax_id,
            should_impose_tax: vendorData.shouldImposeTax,

            phone: vendorData.phone,
            fax: vendorData.fax,
            address: vendorData.address,
            contact: vendorData.contact,
          },
          product_id: item.product_id,
          mrp_id: matchedMrp.id,
          document_note: documentNote,
          spec: item.spec,
          quantity: item.quantity,
          unit: item.unit,
          unit_price: item.unit_price ? Number(item.unit_price) : null,
          total_amount:
            Math.round(Number(item.quantity) * Number(item.unit_price)) || null,
          tax_amount: null,
          grand_total: null,
          logistics_info: {
            provider: vendorData.logisticsProvider,
            notes: vendorData.notes,
            batch_id: submissionBatchId,
            outer_pack_id: outId,
            inner_pack_id: inId,
            quotation_id: sourceQuotationId,
          },
        };
        const coRes = await fetchWithAuth("/api/customer_orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(coPayload),
        });
        if (!coRes.ok) throw new Error("客戶訂貨單建立失敗，請確認 API");
        startingCOSeq++;
      }

      showAlert("成功", "單據已成功建立", "success");
      setOrderItems([]);
      const nextSeq = dailySequence + 1;
      setDailySequence(nextSeq);
      setFormItems([createEmptyRow(nextSeq)]);
      setDocumentNote("");
      setPackageOrderNote("");
      setVendorData({
        id: "",
        name: "",
        tax_id: "",
        shouldImposeTax: true,
        phone: "",
        fax: "",
        address: "",
        shippingDate: "",
        logisticsProvider: "",
        should_impose_tax: true,
        notes: "",
      });
      setActiveTabIds({});
      fetchData();
    } catch (err) {
      showAlert("暫存失敗", err.message, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePreviewOrder = (order, e) => {
    if (e) e.stopPropagation();
    setPreviewData(order);
    setIsPreviewModalOpen(true);
  };

  const handlePreviewBatch = (group, e) => {
    if (e) e.stopPropagation();
    const combinedCmoArray = group.plans.flatMap((p) =>
      p.customer_orders && Array.isArray(p.customer_orders)
        ? p.customer_orders
        : [p.customer_orders || p],
    );
    if (combinedCmoArray.length === 0) return;
    setPreviewData({ ...group.plans[0], customer_orders: combinedCmoArray });
    setIsPreviewModalOpen(true);
  };

  const handlePrintOrder = (order, e) => {
    if (e) e.stopPropagation();
    setPrintData(order);
    setTimeout(() => {
      const cmoArray =
        order.customer_orders && Array.isArray(order.customer_orders)
          ? order.customer_orders
          : [order.customer_orders || order];
      const targetOrderNumber = cmoArray[0]?.order_number;
      const originalTitle = document.title;
      document.title = `客戶訂貨單_${targetOrderNumber || order.note_number || "預覽"}`;
      window.print();
      document.title = originalTitle;
    }, 150);
  };

  const handlePrintBatch = (group, e) => {
    if (e) e.stopPropagation();
    const combinedCmoArray = group.plans.flatMap((p) =>
      p.customer_orders && Array.isArray(p.customer_orders)
        ? p.customer_orders
        : [p.customer_orders || p],
    );
    if (combinedCmoArray.length === 0) return;
    setPrintData({ ...group.plans[0], customer_orders: combinedCmoArray });
    setTimeout(() => {
      const originalTitle = document.title;
      document.title = `客戶訂貨單_合併列印`;
      window.print();
      document.title = originalTitle;
    }, 150);
  };

  const handlePrintPreview = () => {
    if (previewData) {
      setPrintData(previewData);
      setTimeout(() => {
        const originalTitle = document.title;
        document.title = `客戶訂貨單_預覽`;
        window.print();
        document.title = originalTitle;
      }, 150);
    }
  };

  const doesPlanHaveShortage = (plan) => {
    if (!plan) return false;
    const displayId = plan.frontend_temp_id || plan.id;
    const planAlloc = allocations[displayId];
    if (!planAlloc) return true;

    for (const key of Object.keys(planAlloc)) {
      if (key === "_base_qty" || key === "_productId") continue;
      const mat = planAlloc[key];
      if (!mat || mat.type === "SEMI") continue;

      const batchList = (Array.isArray(mat.batches) ? mat.batches : []).filter(
        (b) => !isDisposedBatch(b),
      );

      if (batchList.length === 0) {
        return true;
      }

      let usedSum = 0;
      for (const b of batchList) {
        usedSum += parseFloat(b?.used) || 0;
      }
      const reqQty = Number(mat.requiredQty) || 0;
      if (mat.isShortage || usedSum < parseFloat(reqQty)) {
        return true;
      }
    }

    return false;
  };

  const doesPlanOrChildrenHaveShortage = (plan, visited = new Set()) => {
    if (!plan) return false;
    const visitKey = String(plan.mrp_id || plan.id);
    if (visited.has(visitKey)) return false;
    visited.add(visitKey);

    if (doesPlanHaveShortage(plan)) {
      return true;
    }

    if (plan.mrp_id) {
      const children = mrpPlans.filter(
        (p) => String(p.parent_id) === String(plan.mrp_id),
      );
      for (const child of children) {
        if (doesPlanOrChildrenHaveShortage(child, visited)) {
          return true;
        }
      }
    }

    return false;
  };

  const handleConvertToProduction = (id, e) => {
    if (e) e.stopPropagation();

    const plan = mrpPlans.find((p) => p.id === id);
    if (!plan || doesPlanOrChildrenHaveShortage(plan)) {
      return;
    }

    let outer_pack_id = null;
    let inner_pack_id = null;
    let spec = "";
    let sales_unit = "";
    let sales_pack_unit = "";
    let quotation_id = null;

    if (plan && plan.customer_orders && plan.customer_orders.length > 0) {
      const primaryCmo = plan.customer_orders[0];
      outer_pack_id = primaryCmo.logistics_info?.outer_pack_id || null;
      inner_pack_id = primaryCmo.logistics_info?.inner_pack_id || null;
      quotation_id = primaryCmo.logistics_info?.quotation_id || null;
      spec = primaryCmo.spec || "";
      sales_unit = primaryCmo.unit || "";

      const matchedRel = productRelations.find(
        (r) => String(r.product) === String(primaryCmo.product_id),
      );
      if (matchedRel) {
        const po = packageOrders.find(
          (p) => String(p.id) === String(matchedRel.package_order),
        );
        if (po && po.sales_pack_unit) {
          sales_pack_unit = po.sales_pack_unit;
        }
      }
    }

    showConfirm(
      "製作生產單",
      "確認要將此單據轉為生產單嗎？\n這將會實際扣除批號庫存。",
      async () => {
        closeDialog();
        setIsSubmitting(true);
        try {
          const res = await fetchWithAuth("/api/mrp/convert_to_production", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mrp_id: id,
              outer_pack_id,
              inner_pack_id,
              spec,
              sales_unit,
              sales_pack_unit,
              quotation_id,
            }),
          });
          const json = await res.json();
          if (res.ok) {
            showAlert("操作成功", "成功轉為生產單並完成扣庫", "success");
            fetchData();
          } else throw new Error(json.error || "轉換失敗");
        } catch (err) {
          showAlert("錯誤", err.message, "error");
        } finally {
          setIsSubmitting(false);
        }
      },
    );
  };

  const handleBatchConvertToProduction = (group, e) => {
    if (e) e.stopPropagation();

    const batchHasShortage = group.plans.some((d) =>
      doesPlanOrChildrenHaveShortage(d),
    );
    if (batchHasShortage) {
      return;
    }

    showConfirm(
      "批量製作生產單",
      `確認要將此訂購單下的 ${group.plans.length} 筆項目全部轉為生產單嗎？\n這將會實際扣除批號庫存。`,
      async () => {
        closeDialog();
        setIsSubmitting(true);
        try {
          const promises = group.plans
            .filter((d) => d.status.toUpperCase() === "PENDING")
            .map(async (d) => {
              let outer_pack_id = null;
              let inner_pack_id = null;
              let spec = "";
              let sales_unit = "";
              let sales_pack_unit = "";
              let quotation_id = null;

              if (d.customer_orders && d.customer_orders.length > 0) {
                const primaryCmo = d.customer_orders[0];
                outer_pack_id =
                  primaryCmo.logistics_info?.outer_pack_id || null;
                inner_pack_id =
                  primaryCmo.logistics_info?.inner_pack_id || null;
                quotation_id = primaryCmo.logistics_info?.quotation_id || null;
                spec = primaryCmo.spec || "";
                sales_unit = primaryCmo.unit || "";

                const matchedRel = productRelations.find(
                  (r) => String(r.product) === String(primaryCmo.product_id),
                );
                if (matchedRel) {
                  const po = packageOrders.find(
                    (p) => String(p.id) === String(matchedRel.package_order),
                  );
                  if (po && po.sales_pack_unit) {
                    sales_pack_unit = po.sales_pack_unit;
                  }
                }
              }

              const res = await fetchWithAuth(
                "/api/mrp/convert_to_production",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    mrp_id: d.id,
                    outer_pack_id,
                    inner_pack_id,
                    spec,
                    sales_unit,
                    sales_pack_unit,
                    quotation_id,
                  }),
                },
              );
              const json = await res.json();
              if (!res.ok)
                throw new Error(
                  json.error || `單據 ${d.product_name} 轉換失敗`,
                );
              return json;
            });
          await Promise.all(promises);
          showAlert(
            "操作成功",
            "全部單據已成功轉為生產單並完成扣庫",
            "success",
          );
          fetchData();
        } catch (err) {
          showAlert("批量轉換錯誤", err.message, "error");
        } finally {
          setIsSubmitting(false);
        }
      },
    );
  };

  const getProductStockBatches = (productId, requiredQty) => {
    const req = Number(requiredQty) || 0;
    const prodBatches = batches
      .filter(
        (b) =>
          String(b.material) === String(productId) &&
          !isDisposedBatch(b) &&
          parseFloat(b.remaining_qty) > 0,
      )
      .sort((a, b) => new Date(a.received_date) - new Date(b.received_date));

    let remainingToFulfill = req;
    return prodBatches.map((b) => {
      const avail = parseFloat(b.remaining_qty) || 0;
      let used = 0;
      if (remainingToFulfill > 0) {
        used = Math.min(avail, remainingToFulfill);
        remainingToFulfill -= used;
      }
      return {
        id: b.id,
        batch_number: b.batch_number,
        received_date: b.received_date,
        available: avail,
        remaining_qty: avail,
        used: used > 0 ? roundToDisplay(used, "PRODUCT").toString() : "",
      };
    });
  };

  const filteredMrp = useMemo(() => {
    return mrpPlans.filter((d) => {
      const vInfo = d.vendor_info || {};
      const matchVendor =
        !filterVendor || (vInfo.name && vInfo.name.includes(filterVendor));
      const matchProduct =
        !filterProduct ||
        (d.product_name && d.product_name.includes(filterProduct));
      const isRoot = !d.parent_id;
      return matchVendor && matchProduct && isRoot;
    });
  }, [mrpPlans, filterVendor, filterProduct]);

  const groupedMrpPlans = useMemo(() => {
    const groups = {};
    filteredMrp.forEach((d) => {
      d.customer_orders.forEach((dco) => {
        const batchId = dco.logistics_info.batch_id;
        if (!groups[batchId])
          groups[batchId] = {
            batchId,
            plans: [],
            createdAt: d.created_at,
            vendorInfo: d.vendor_info,
          };
        groups[batchId].plans.push(d);
      });
    });
    return Object.values(groups).sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    );
  }, [filteredMrp]);

  const CustomerOrderTemplate = ({ order }) => {
    if (!order) return null;
    const isPreview = order.isPreview;
    let sheets = [];

    if (isPreview) {
      sheets = order.sheets;
    } else {
      const cmoArray =
        order.customer_orders && Array.isArray(order.customer_orders)
          ? order.customer_orders
          : [order.customer_orders || order];

      const orderNos = Array.from(
        new Set(cmoArray.map((c) => c.order_number).filter(Boolean)),
      );

      let currentSeq = 1;
      let packSeq = 1;
      const productItems = [];
      const packItems = [];
      const packageNotes = [];
      const seenPackageNotes = new Set();

      const addPackageNote = (val) => {
        const text = String(val || "").trim();
        if (text && !seenPackageNotes.has(text)) {
          seenPackageNotes.add(text);
          packageNotes.push(text);
        }
      };

      addPackageNote(order.vendor_info?.package_order_note);

      cmoArray.forEach((co) => {
        productItems.push({
          seq: currentSeq++,
          product_code: co.product_code || order.product_code,
          product_name: co.product_name || order.product_name,
          spec: co.spec || order.spec,
          quantity: co.quantity || order.required_qty,
          unit: co.unit || order.unit,
          unit_price: co.unit_price || order.unit_price,
          subtotal: co.total_amount || order.total_amount,
          remark: "",
        });

        if (co.package_items && co.package_items.length > 0) {
          let po = null;
          const matchedRel = productRelations.find(
            (r) => String(r.product) === String(co.product_id),
          );
          if (matchedRel) {
            po = packageOrders.find(
              (p) => String(p.id) === String(matchedRel.package_order),
            );
          }

          const outer_pack_id = co.logistics_info?.outer_pack_id;
          const inner_pack_id = co.logistics_info?.inner_pack_id;

          co.package_items.forEach((pkg) => {
            let unitToUse = pkg.unit;
            if (po && po.packaging_info) {
              const pkgInfo = po.packaging_info.find((p) => {
                const mat = materials.find((m) => m.code === pkg.product_code);
                if (mat && String(p.material_id) === String(mat.id))
                  return true;
                if (
                  mat &&
                  p.layer === "outer" &&
                  String(outer_pack_id) === String(mat.id)
                )
                  return true;
                if (
                  mat &&
                  p.layer === "inner" &&
                  String(inner_pack_id) === String(mat.id)
                )
                  return true;
                return false;
              });

              if (pkgInfo) {
                if (pkgInfo.layer === "outer" && po.sales_unit)
                  unitToUse = po.sales_unit;
                if (pkgInfo.layer === "inner" && po.sales_pack_unit)
                  unitToUse = po.sales_pack_unit;
              }
            }

            let remarkStr = "";
            const parentMrp = mrpPlans.find((p) => p.id === co.mrp);
            if (parentMrp) {
              addPackageNote(parentMrp.vendor_info?.package_order_note);
              mrpPlans
                .filter((p) => p.parent_id === parentMrp.mrp_id)
                .forEach((child) =>
                  addPackageNote(child.vendor_info?.package_order_note),
                );

              const childMrp = mrpPlans.find((p) => {
                if (p.parent_id !== parentMrp.mrp_id) return false;
                try {
                  const info =
                    typeof p.batch_inventory_info === "string"
                      ? JSON.parse(p.batch_inventory_info)
                      : p.batch_inventory_info;
                  if (Array.isArray(info)) {
                    return info.some(
                      (i) =>
                        i.is_pack === 1 ||
                        i.is_pack === true ||
                        i.type === "PACKAGING",
                    );
                  } else if (info && typeof info === "object") {
                    return Object.values(info).some(
                      (i) =>
                        i &&
                        (i.is_pack === 1 ||
                          i.is_pack === true ||
                          i.type === "PACKAGING"),
                    );
                  }
                } catch (e) {}
                return false;
              });

              if (childMrp && childMrp.batch_inventory_info) {
                const info =
                  typeof childMrp.batch_inventory_info === "string"
                    ? JSON.parse(childMrp.batch_inventory_info)
                    : childMrp.batch_inventory_info;
                const infoArray = Array.isArray(info)
                  ? info
                  : Object.values(info);
                const alloc = infoArray.find(
                  (a) => String(a.code) === String(pkg.product_code),
                );
                if (alloc && alloc.batches) {
                  remarkStr = generateBatchRemark(alloc.batches, pkg.unit);
                }
              }
            }

            packItems.push({
              seq: packSeq++,
              product_code: pkg.product_code,
              product_name: pkg.product_name,
              spec: "",
              quantity: pkg.quantity,
              unit: unitToUse,
              unit_price: null,
              subtotal: null,
              remark: remarkStr,
            });
          });
        }
      });

      const primaryCmo = cmoArray[0] || {};
      const orderNoStr = orderNos.join(", ") || order.order_number || "";

      const totalAmt =
        cmoArray.reduce(
          (sum, curr) => sum + Number(curr.total_amount || 0),
          0,
        ) || order.total_amount;
      const taxAmt = Math.round(totalAmt * 0.05);

      const baseSheetInfo = {
        order_date: primaryCmo.order_date || order.order_date || "",
        delivery_date: primaryCmo.delivery_date || order.delivery_date || "",
        customer: primaryCmo.customer_info || order.customer_info || {},
        logistics: primaryCmo.logistics_info || order.logistics_info || {},
      };

      sheets.push({
        ...baseSheetInfo,
        isPackaging: false,
        order_number: orderNoStr,
        items: productItems,
        totals: {
          total_amount: totalAmt,
          tax_amount: taxAmt,
          grand_total: totalAmt + taxAmt,
          document_note: primaryCmo.document_note || order.document_note || "",
        },
      });

      if (packItems.length > 0) {
        let packIdx = 1;
        const parentMrp = mrpPlans.find((p) => p.id === primaryCmo.mrp);
        if (parentMrp) {
          addPackageNote(parentMrp.vendor_info?.package_order_note);
          const childMrp = mrpPlans.find((p) => {
            if (p.parent_id !== parentMrp.mrp_id) return false;
            try {
              const info =
                typeof p.batch_inventory_info === "string"
                  ? JSON.parse(p.batch_inventory_info)
                  : p.batch_inventory_info;
              if (Array.isArray(info)) {
                return info.some(
                  (i) =>
                    i.is_pack === 1 ||
                    i.is_pack === true ||
                    i.type === "PACKAGING",
                );
              } else if (info && typeof info === "object") {
                return Object.values(info).some(
                  (i) =>
                    i &&
                    (i.is_pack === 1 ||
                      i.is_pack === true ||
                      i.type === "PACKAGING"),
                );
              }
            } catch (e) {}
            return false;
          });
          if (childMrp) {
            const parts = childMrp.mrp_id.split("-");
            packIdx = parts[parts.length - 1];
          }
        }
        const packOrderNo =
          orderNos.length > 0
            ? orderNos.map((no) => `${no}-${packIdx}`).join(", ")
            : `${order.order_number || ""}-${packIdx}`;

        sheets.push({
          ...baseSheetInfo,
          isPackaging: true,
          order_number: packOrderNo,
          items: packItems,
          package_order_note: packageNotes.join("；"),
          totals: {
            total_amount: 0,
            tax_amount: 0,
            grand_total: 0,
            document_note:
              primaryCmo.document_note || order.document_note || "",
          },
        });
      }
    }

    const renderSheet = (title, items, displayOrderNo, isPack, sheetData) => {
      const paddedItems = [...items];
      while (paddedItems.length < 10) paddedItems.push(null);

      const sheetTotals = sheetData.totals;

      return (
        <div
          key={`${title}-${displayOrderNo}`}
          className="bg-white font-sans text-black relative p-6 print:p-0 print:mb-0 mb-8 last:mb-0"
          style={{ pageBreakAfter: "always" }}
        >
          <div className="mb-2 w-full">
            <div className="flex justify-between items-end">
              <div className="flex-1">
                <div className="text-lg">基香食品有限公司</div>
                <div className="text-sm">桃園市觀音區崙坪里1鄰1-10號</div>
              </div>
              <div className="flex-1 text-center">
                <h1 className="text-3xl font-bold tracking-[0.5em] m-0 ml-[0.5em] whitespace-nowrap">
                  {title}
                </h1>
              </div>
              <div className="flex-1"></div>
            </div>
            <div className="flex justify-between text-sm mt-2">
              <div className="flex-1">電 話: 03-4988228</div>
              <div className="flex-1 text-center pr-[4.5rem]">
                傳 真: 03-4988159
              </div>
              <div className="flex-1 text-right">版次:03 第 1 頁,共 1 頁</div>
            </div>
          </div>
          <table className="w-full border-collapse border border-black mb-2 text-sm">
            <tbody>
              <tr>
                <td className="border border-black px-3 py-1 align-top w-[40%]">
                  客戶名稱：{sheetData.customer.name || ""}
                </td>
                <td className="border border-black px-3 py-1 align-top w-[30%]">
                  客戶編號：{sheetData.customer.code || ""}
                </td>
                <td className="border border-black px-3 py-1 align-top w-[30%]">
                  單據日期：{sheetData.order_date}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-3 py-1 align-top">
                  客戶統編：{sheetData.customer.tax_id || ""}
                </td>
                <td className="border border-black px-3 py-1 align-top">
                  聯 絡 人：{sheetData.customer.contact || ""}
                </td>
                <td className="border border-black px-3 py-1 align-top">
                  單據編號：{displayOrderNo}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-3 py-1 align-top">
                  客戶電話：{sheetData.customer.phone || ""}
                </td>
                <td className="border border-black px-3 py-1 align-top">
                  客戶傳真：{sheetData.customer.fax || ""}
                </td>
                <td className="border border-black px-3 py-1 align-top">
                  交貨日期：{sheetData.delivery_date}
                </td>
              </tr>
              <tr>
                <td
                  className="border border-black px-3 py-1 align-top"
                  colSpan="3"
                >
                  送貨地址：{sheetData.customer.address || ""}{" "}
                  {sheetData.logistics.notes &&
                    ` (備註: ${sheetData.logistics.notes})`}
                </td>
              </tr>
            </tbody>
          </table>
          <table className="w-full border-collapse border border-black text-center text-sm">
            <thead>
              <tr className="font-normal">
                <th className="border border-black px-2 py-1 w-[4%] font-normal">
                  序
                </th>
                <th className="border border-black px-2 py-1 w-[14%] font-normal">
                  貨品編號
                </th>
                <th className="border border-black px-2 py-1 w-[22%] font-normal">
                  品名
                </th>
                <th className="border border-black px-2 py-1 w-[12%] font-normal">
                  規格
                </th>
                <th className="border border-black px-2 py-1 w-[5%] font-normal">
                  數量
                </th>
                <th className="border border-black px-2 py-1 w-[5%] font-normal">
                  單位
                </th>
                <th className="border border-black px-2 py-1 w-[8%] font-normal">
                  單價
                </th>
                <th className="border border-black px-2 py-1 w-[10%] font-normal">
                  小計
                </th>
                <th className="border border-black px-2 py-1 w-[20%] font-normal">
                  備註
                </th>
              </tr>
            </thead>
            <tbody>
              {paddedItems.map((item, idx) => (
                <tr key={idx}>
                  <td className="border border-black px-2 py-1 text-center">
                    {item ? item.seq : ""}
                  </td>
                  <td
                    className={`border border-black px-2 py-1 ${item ? "text-left" : "text-transparent"}`}
                  >
                    {item ? item.product_code : "."}
                  </td>
                  <td
                    className={`border border-black px-2 py-1 ${item ? "text-left" : "text-transparent"}`}
                  >
                    {item ? item.product_name : "."}
                  </td>
                  <td
                    className={`border border-black px-2 py-1 ${item ? "text-left" : "text-transparent"}`}
                  >
                    {item ? item.spec : "."}
                  </td>
                  <td className="border border-black px-2 py-1 text-right">
                    {item && item.quantity != null
                      ? Number(item.quantity).toLocaleString(undefined, {
                          maximumFractionDigits: 4,
                        })
                      : ""}
                  </td>
                  <td className="border border-black px-2 py-1 text-center">
                    {item ? item.unit : ""}
                  </td>
                  <td className="border border-black px-2 py-1 text-right">
                    {item && item.unit_price != null
                      ? Number(item.unit_price).toLocaleString(undefined, {
                          maximumFractionDigits: 4,
                        })
                      : ""}
                  </td>
                  <td className="border border-black px-2 py-1 text-right">
                    {item && item.subtotal != null
                      ? Number(item.subtotal).toLocaleString(undefined, {
                          maximumFractionDigits: 4,
                        })
                      : ""}
                  </td>
                  <td
                    className={`border border-black px-2 py-1 whitespace-pre-wrap ${item ? "text-left" : ""}`}
                  >
                    {item ? item.remark || "" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full border-collapse border border-black border-t-0 text-sm">
            <tbody>
              <tr>
                <td className="border-r border-b border-black px-3 py-1 align-top w-[35%]">
                  合計金額：
                  {Number(sheetTotals.total_amount || 0).toLocaleString(
                    undefined,
                    {
                      maximumFractionDigits: 4,
                    },
                  )}
                </td>
                <td className="border-r border-b border-black px-3 py-1 align-top w-[30%] text-center">
                  營業稅：
                  {Number(sheetTotals.tax_amount || 0).toLocaleString(
                    undefined,
                    {
                      maximumFractionDigits: 4,
                    },
                  )}
                </td>
                <td className="border-b border-black px-3 py-1 align-top w-[35%]">
                  總計金額：
                  {Number(sheetTotals.grand_total || 0).toLocaleString(
                    undefined,
                    {
                      maximumFractionDigits: 4,
                    },
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 align-top" colSpan="3">
                  <div className="flex justify-between mb-2">
                    <div className="w-[50%] flex items-start gap-3 flex-wrap">
                      <span>
                        單據備註：{!isPack ? sheetTotals.document_note : ""}
                      </span>
                      {isPack && sheetData.package_order_note && (
                        <span>{sheetData.package_order_note}</span>
                      )}
                    </div>
                    <div className="w-[25%] flex items-center">
                      車輛是否清潔：
                      <div className="w-5 h-5 border border-black ml-2 inline-block"></div>
                    </div>
                    <div className="w-[25%] flex items-center">
                      車輛是否上鎖：
                      <div className="w-5 h-5 border border-black ml-2 inline-block"></div>
                    </div>
                  </div>
                  <div className="flex justify-between">
                    <div className="w-[65%]">
                      車輛溫度：
                      <span className="inline-block w-16 border-b border-black mx-1"></span>
                      °C 冷藏：0-7°C , 冷凍：-18°C 以下。
                    </div>
                    <div className="w-[35%]">
                      運輸方式：
                      {sheetData.logistics.provider || "___________________"}
                    </div>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <div className="flex justify-between mt-3 px-6 text-sm">
            <div>主 管：</div>
            <div>經 辦：</div>
            <div>出 貨：</div>
            <div>簽 收：</div>
            <div>表號：C-32</div>
          </div>
        </div>
      );
    };

    return (
      <div className="flex flex-col">
        {sheets.map((sheet) =>
          renderSheet(
            sheet.isPackaging ? "包 裝 單" : "客 戶 訂 貨 單",
            sheet.items,
            sheet.order_number,
            sheet.isPackaging,
            sheet,
          ),
        )}
      </div>
    );
  };

  const CustomerOrderPrintTemplate = ({ data }) => {
    if (!data) return null;
    return (
      <div className="hidden print:block w-full bg-white text-black font-sans mx-auto print:pt-4">
        <style>{`
          @media print { 
          @page { 
            size: A4 landscape; 
            margin: 8mm 10mm; 
          } 
          html, body { 
            width: 100% !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact !important; 
            print-color-adjust: exact !important; 
          }
          table {
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          thead {
            display: table-header-group;
          }
          .print-avoid-break {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
        `}</style>
        <CustomerOrderTemplate order={data} />
      </div>
    );
  };

  return (
    <>
      <div className="print:hidden p-5 md:p-8 lg:p-10 max-w-7xl mx-auto bg-slate-50/60 min-h-screen font-sans text-slate-900 w-full">
        {/* Apple 風格頁面標頭 */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-7 gap-4">
          <div>
            <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 tracking-tight">
              建立客戶訂購單
            </h2>
            <p className="text-slate-500 mt-1.5 text-sm font-medium">
              配置客戶訂購明細、展開配方與包材，並自動排除已處置批號
            </p>
          </div>
        </div>

        <div className="bg-blue-50/75 backdrop-blur-xl text-blue-900 text-sm p-5 md:p-6 rounded-[24px] mb-7 border border-blue-200/60 shadow-2xs print:hidden">
          <p className="flex items-center gap-2 font-bold mb-2.5 text-base">
            <span className="text-lg leading-none">💡</span> 系統功能說明
          </p>
          <ul className="list-disc list-inside space-y-1.5 ml-2 text-slate-700 font-medium">
            <li>選定客戶後即可配置產品、拆解內部製造成本與設定報價係數。</li>
            <li>
              包材結構採用分組設定，完整支援外箱大單位與內袋輔助單位對應。
            </li>
            <li>
              已報廢、歸零或停用（處置狀態非「無」）之批號已自動排除，不會出現在可用庫存分配中。
            </li>
          </ul>
        </div>

        {/* Apple 風格 Segmented Control 分頁列 + 缺料動作 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div className="inline-flex bg-slate-200/70 backdrop-blur-md p-1 rounded-full w-fit shadow-inner border border-slate-200/60">
            <button
              onClick={() => setActiveMainTab("create")}
              className={`px-6 md:px-7 py-2.5 rounded-full text-sm font-bold transition-all duration-200 ${
                activeMainTab === "create"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              新增訂購單
            </button>
            <button
              onClick={() => setActiveMainTab("view")}
              className={`px-6 md:px-7 py-2.5 rounded-full text-sm font-bold transition-all duration-200 flex items-center gap-2 ${
                activeMainTab === "view"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>查看線上單據</span>
              <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-blue-50 text-blue-700 border border-blue-200/70">
                {mrpPlans.filter((mrp) => mrp.parent_id === null).length}
              </span>
            </button>
          </div>

          {collectedShortageItems.length > 0 && (
            <button
              type="button"
              onClick={handleGenerateShortageList}
              disabled={isGeneratingShortage || isSubmitting}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-full shadow-[0_4px_12px_rgba(245,158,11,0.25)] transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed text-xs md:text-sm whitespace-nowrap w-fit active:scale-95"
            >
              {isGeneratingShortage ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ClipboardList size={16} strokeWidth={2.5} />
              )}
              <span>
                一鍵產出缺料清單 ({collectedShortageItems.length} 項缺料)
              </span>
            </button>
          )}
        </div>

        {activeMainTab === "create" ? (
          <div>
            <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 mb-8 overflow-hidden w-full">
              <div className="p-6 md:p-8 bg-slate-50/60 border-b border-slate-200/70">
                <h3 className="text-base md:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2.5 mb-5">
                  <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200/60">
                    <FileText size={16} strokeWidth={2.4} />
                  </span>
                  <span>1. 客戶訂單與出貨資訊</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
                  <div className="relative lg:col-span-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      指定客戶 <span className="text-rose-500">*</span>
                    </label>
                    <FilterableDropdown
                      value={vendorData.id}
                      onChange={(valId) => {
                        const v = vendors.find((ven) => ven.id === valId);
                        if (v) handleSelectVendor(v);
                      }}
                      options={vendors}
                      placeholder="選擇客戶"
                      renderItem={(v) => `[${v.code || "無代碼"}] ${v.name}`}
                    />
                  </div>
                  <div className="lg:col-span-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      客戶統編
                    </label>
                    <input
                      type="text"
                      disabled={!vendorData.id}
                      value={vendorData.tax_id}
                      onChange={(e) =>
                        setVendorData({ ...vendorData, tax_id: e.target.value })
                      }
                      className="w-full h-11 px-4 py-2 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 text-slate-800 text-sm font-semibold transition-all shadow-2xs disabled:opacity-60 disabled:bg-slate-50"
                    />
                  </div>
                  <div className="lg:col-span-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      預計出貨日期 <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      disabled={!vendorData.id}
                      value={vendorData.shippingDate}
                      onChange={(e) =>
                        setVendorData({
                          ...vendorData,
                          shippingDate: e.target.value,
                        })
                      }
                      className="w-full h-11 px-4 py-2 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 text-slate-800 text-sm font-semibold transition-all shadow-2xs disabled:opacity-60 disabled:bg-slate-50"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      出貨地址
                    </label>
                    <input
                      type="text"
                      disabled={!vendorData.id}
                      value={vendorData.address}
                      onChange={(e) =>
                        setVendorData({
                          ...vendorData,
                          address: e.target.value,
                        })
                      }
                      className="w-full h-11 px-4 py-2 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 text-slate-800 text-sm font-semibold transition-all shadow-2xs disabled:opacity-60 disabled:bg-slate-50"
                    />
                  </div>
                  <div className="lg:col-span-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      物流商選擇 <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <select
                        disabled={!vendorData.id}
                        value={vendorData.logisticsProvider}
                        onChange={(e) =>
                          setVendorData({
                            ...vendorData,
                            logisticsProvider: e.target.value,
                          })
                        }
                        className="appearance-none w-full h-11 bg-white border border-slate-200/90 rounded-xl pl-4 pr-10 py-2 text-sm font-semibold focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all shadow-2xs cursor-pointer text-slate-800 disabled:opacity-60 disabled:bg-slate-50 disabled:cursor-not-allowed"
                      >
                        <option value="">選擇物流商</option>
                        {logisticsOptions.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={18}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                    </div>
                  </div>
                  {(vendorData.needs_changeover_fee ||
                    vendorData.needs_shipping_fee) && (
                    <>
                      {vendorData.needs_changeover_fee && (
                        <div className="lg:col-span-1">
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                            換線處理費 (NT$)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={changeoverFee}
                            onChange={(e) => setChangeoverFee(e.target.value)}
                            placeholder="0"
                            className="w-full h-11 px-4 py-2 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 text-slate-800 text-sm font-mono font-semibold transition-all shadow-2xs"
                          />
                        </div>
                      )}
                      {vendorData.needs_shipping_fee && (
                        <div className="lg:col-span-1">
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                            運費 (NT$)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={shippingFee}
                            onChange={(e) => setShippingFee(e.target.value)}
                            placeholder="0"
                            className="w-full h-11 px-4 py-2 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 text-slate-800 text-sm font-mono font-semibold transition-all shadow-2xs"
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="p-6 md:p-8">
                <div className="flex justify-between items-center mb-6 gap-3">
                  <h3 className="text-base md:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200/60">
                      <ReceiptText size={16} strokeWidth={2.4} />
                    </span>
                    <span>2. 填寫訂單明細</span>
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    disabled={!vendorData.id}
                    className="text-xs md:text-sm bg-slate-100/90 text-slate-700 px-4 md:px-5 py-2.5 rounded-full hover:bg-slate-200/80 font-semibold transition-all flex items-center gap-1.5 border border-slate-200/80 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
                  >
                    <Plus size={16} strokeWidth={2.5} /> 新增明細
                  </button>
                </div>
                <div className="space-y-6">
                  {formItems.map((item, index) => {
                    const subtotal = Math.round(
                      (Number(item.quantity) || 0) *
                        (Number(item.unit_price) || 0),
                    );
                    const activeTab = activeFormTabs[item.id] || "DETAIL";

                    return (
                      <div
                        key={item.id}
                        className="bg-white border border-slate-200/80 rounded-[24px] shadow-2xs relative group transition-all hover:border-slate-300 hover:shadow-sm overflow-hidden"
                      >
                        {formItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(item.id)}
                            className="absolute top-3.5 right-4 w-8 h-8 flex items-center justify-center bg-white text-slate-400 hover:text-white hover:bg-rose-500 rounded-full border border-slate-200 transition-all shadow-2xs z-10"
                          >
                            <Trash2 size={15} strokeWidth={2.4} />
                          </button>
                        )}

                        <div className="flex overflow-x-auto border-b border-slate-200/70 custom-scrollbar bg-slate-50/60 px-5 md:px-6 pt-3.5 gap-1">
                          <div
                            className={`flex items-center gap-2 px-4 md:px-5 py-2.5 border-b-[2.5px] cursor-pointer transition-all whitespace-nowrap rounded-t-xl text-sm ${
                              activeTab === "DETAIL"
                                ? "border-blue-600 text-blue-700 bg-white font-bold"
                                : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-white/60 font-semibold"
                            }`}
                            onClick={() =>
                              setActiveFormTabs((prev) => ({
                                ...prev,
                                [item.id]: "DETAIL",
                              }))
                            }
                          >
                            <ReceiptText size={15} /> 訂購規格與數量
                          </div>
                          <div
                            className={`flex items-center gap-2 px-4 md:px-5 py-2.5 border-b-[2.5px] cursor-pointer transition-all whitespace-nowrap rounded-t-xl text-sm ${
                              activeTab === "HISTORY"
                                ? "border-blue-600 text-blue-700 bg-white font-bold"
                                : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-white/60 font-semibold"
                            }`}
                            onClick={() => {
                              if (!vendorData.id) {
                                showAlert("提示", "請先選擇客戶", "warning");
                                return;
                              }
                              setActiveFormTabs((prev) => ({
                                ...prev,
                                [item.id]: "HISTORY",
                              }));
                            }}
                          >
                            <History size={15} /> 歷史購買紀錄
                          </div>
                        </div>

                        <div className="p-5 md:p-7">
                          {activeTab === "DETAIL" ? (
                            <div className="space-y-5 animate-in fade-in zoom-in-95 duration-150">
                              <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-200/60 space-y-4 w-full">
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                                  產品與規格資訊{" "}
                                  <span className="text-rose-500">*</span>
                                </label>
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 w-full">
                                  <div className="w-full">
                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                                      選擇成品
                                    </label>
                                    <FilterableDropdown
                                      disabled={!vendorData.id}
                                      value={item.product_id}
                                      onChange={(valId) => {
                                        const prod = readyProducts.find(
                                          (m) => String(m.id) === String(valId),
                                        );
                                        if (prod)
                                          handleSelectProduct(item.id, prod);
                                      }}
                                      options={readyProducts}
                                      placeholder={
                                        vendorData.id
                                          ? "選擇已報價成品"
                                          : "請先選擇客戶"
                                      }
                                      renderItem={(m) => (
                                        <div className="flex justify-between items-center w-full">
                                          <span className="text-xs text-slate-400 shrink-0 font-mono">
                                            [{m.code}]
                                          </span>
                                          <span className="text-sm text-slate-800 ml-2.5 font-semibold">
                                            {m.name}
                                          </span>
                                        </div>
                                      )}
                                    />
                                  </div>

                                  <div className="w-full">
                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                                      規格範本
                                    </label>
                                    <FilterableDropdown
                                      disabled={!item.product_id}
                                      value={item.profile_id || ""}
                                      onChange={(valId) =>
                                        handleSelectProfile(item.id, valId)
                                      }
                                      options={[
                                        { id: "", name: "選擇規格" },
                                        ...(() => {
                                          const matchedQuotes =
                                            customerQuotes.filter(
                                              (q) =>
                                                String(q.product_detail?.id) ===
                                                String(item.product_id),
                                            );

                                          if (matchedQuotes.length > 0) {
                                            return matchedQuotes.map((q) => {
                                              const matchedRel =
                                                productRelations.find(
                                                  (r) =>
                                                    String(r.product) ===
                                                      String(item.product_id) &&
                                                    r.is_active !== false,
                                                );
                                              const po = matchedRel
                                                ? packageOrders.find(
                                                    (p) =>
                                                      String(p.id) ===
                                                      String(
                                                        matchedRel.package_order,
                                                      ),
                                                  )
                                                : null;

                                              const prefix =
                                                po && po.order_number
                                                  ? `[${po.order_number}] `
                                                  : "";

                                              return {
                                                id: String(q.id),
                                                name: `${prefix}${q.spec || `規格 ${q.id}`}`,
                                              };
                                            });
                                          }

                                          return productRelations
                                            .filter(
                                              (r) =>
                                                String(r.product) ===
                                                  String(item.product_id) &&
                                                r.is_active !== false,
                                            )
                                            .map((rel) => {
                                              const po = packageOrders.find(
                                                (p) =>
                                                  String(p.id) ===
                                                  String(rel.package_order),
                                              );
                                              const poCode = po?.order_number
                                                ? `[${po.order_number}] `
                                                : "";
                                              return {
                                                id: `pkg_${rel.id}`,
                                                name: `${poCode}${po?.spec || `包裝單 #${rel.package_order}`}`,
                                              };
                                            });
                                        })(),
                                      ]}
                                      placeholder={
                                        item.product_id
                                          ? "選擇報價規格"
                                          : "請先選擇成品"
                                      }
                                    />
                                  </div>

                                  <div className="w-full">
                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                                      規格文字
                                    </label>
                                    <input
                                      type="text"
                                      value={item.spec || ""}
                                      readOnly
                                      disabled={true}
                                      className="w-full h-11 px-4 border border-slate-200/80 rounded-xl text-sm font-semibold outline-none transition-all bg-white/70 text-slate-500 cursor-not-allowed"
                                    />
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col justify-center">
                                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3.5 block">
                                    數量配置
                                  </span>
                                  <div className="flex justify-between items-center gap-3">
                                    <span className="text-base font-bold text-slate-800">
                                      訂購數量{" "}
                                      <span className="text-rose-500">*</span>
                                    </span>
                                    <div className="flex items-center gap-2.5">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        pattern="[0-9]*"
                                        required
                                        disabled={!item.profile_id}
                                        value={item.quantity}
                                        onChange={(e) =>
                                          handleItemChange(
                                            item.id,
                                            "quantity",
                                            e.target.value,
                                          )
                                        }
                                        className="w-32 h-11 text-right bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/90 rounded-xl px-4 py-2 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none text-lg font-mono font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                      />
                                      <span className="text-sm font-bold text-slate-500 min-w-[2rem]">
                                        {item.unit}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="bg-gradient-to-br from-blue-50/60 to-indigo-50/40 p-5 md:p-6 rounded-2xl border border-blue-200/70 shadow-2xs flex flex-col justify-center">
                                  <div className="flex justify-between items-center mb-3 gap-3">
                                    <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                                      單價
                                    </span>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      pattern="[0-9]*"
                                      value={item.unit_price}
                                      onChange={(e) =>
                                        handleItemChange(
                                          item.id,
                                          "unit_price",
                                          e.target.value,
                                        )
                                      }
                                      disabled={!item.profile_id}
                                      placeholder={item.profile_id ? "0" : ""}
                                      className="w-32 h-11 text-right bg-white border border-blue-200/90 rounded-xl px-3.5 py-2 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none text-base font-mono font-bold shadow-2xs transition-all disabled:bg-slate-50/60 disabled:text-blue-800 disabled:cursor-not-allowed"
                                    />
                                  </div>
                                  <div className="flex justify-between items-end pt-3.5 border-t border-blue-200/60">
                                    <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                                      小計
                                    </span>
                                    <span className="text-2xl font-extrabold font-mono text-blue-700 tracking-tight">
                                      ${subtotal.toLocaleString()}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-5 animate-in fade-in zoom-in-95 duration-150">
                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                                  <History
                                    size={17}
                                    className="text-blue-500"
                                  />
                                  客戶{" "}
                                  <span className="text-blue-700">
                                    {vendorData.name}
                                  </span>{" "}
                                  的歷史購買紀錄
                                </h4>
                                <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none bg-slate-50 border border-slate-200/80 px-3.5 py-2 rounded-full hover:bg-slate-100/80 transition-colors">
                                  <input
                                    type="checkbox"
                                    checked={showDeliveryOnly}
                                    onChange={(e) =>
                                      setShowDeliveryOnly(e.target.checked)
                                    }
                                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                                  />
                                  僅顯示已出貨紀錄 (Delivery Notes)
                                </label>
                              </div>

                              <div className="overflow-y-auto max-h-[400px] border border-slate-200/80 rounded-2xl custom-scrollbar bg-slate-50/60">
                                {vendorHistory.loading ? (
                                  <div className="flex flex-col items-center justify-center p-16 text-slate-400 gap-3">
                                    <Loader2
                                      size={28}
                                      className="animate-spin text-blue-500"
                                    />
                                    <span className="font-semibold text-sm">
                                      正在載入歷史紀錄...
                                    </span>
                                  </div>
                                ) : vendorHistory.records.length === 0 ? (
                                  <div className="flex flex-col items-center justify-center p-16 text-slate-400 gap-3">
                                    <Database
                                      size={42}
                                      className="opacity-20"
                                    />
                                    <span className="font-semibold text-sm">
                                      該客戶尚無購買紀錄
                                    </span>
                                  </div>
                                ) : (
                                  <table className="w-full text-left border-collapse whitespace-nowrap bg-white">
                                    <thead className="bg-slate-100/90 border-b border-slate-200/80 text-xs text-slate-500 font-bold tracking-wide sticky top-0 z-10">
                                      <tr>
                                        <th className="py-3 px-4 w-24">類型</th>
                                        <th className="py-3 px-4 w-28">日期</th>
                                        <th className="py-3 px-4">產品名稱</th>
                                        <th className="py-3 px-4 w-36">
                                          單據編號
                                        </th>
                                        <th className="py-3 px-4 w-32 text-center">
                                          包裝單號
                                        </th>
                                        <th className="py-3 px-4 w-40 text-center">
                                          規格
                                        </th>
                                        <th className="py-3 px-4 text-right w-24">
                                          數量
                                        </th>
                                        <th className="py-3 px-4 text-right w-24">
                                          單價
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-sm">
                                      {vendorHistory.records
                                        .filter((r) =>
                                          showDeliveryOnly
                                            ? r.type === "DELIVERY"
                                            : true,
                                        )
                                        .map((r, idx) => (
                                          <tr
                                            key={idx}
                                            className="hover:bg-blue-50/40 transition-colors"
                                          >
                                            <td className="py-3 px-4">
                                              <span
                                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                                  r.type === "ORDER"
                                                    ? "bg-blue-50 text-blue-700 border border-blue-200/80"
                                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                                                }`}
                                              >
                                                {r.type === "ORDER"
                                                  ? "未出貨單"
                                                  : "已出貨單"}
                                              </span>
                                            </td>
                                            <td className="py-3 px-4 text-slate-600 font-medium">
                                              {r.date}
                                            </td>
                                            <td className="py-3 px-4 font-bold text-slate-800 truncate max-w-[180px]">
                                              {r.product_name}
                                            </td>
                                            <td className="py-3 px-4 font-mono font-medium text-slate-500 text-xs">
                                              {r.number}
                                            </td>
                                            <td className="py-3 px-4 text-center font-mono font-bold text-slate-600 text-xs bg-slate-50/50">
                                              {r.package_order_number || "-"}
                                            </td>
                                            <td className="py-3 px-4 text-center text-slate-600 font-semibold bg-slate-50/50">
                                              {r.spec || "-"}
                                            </td>
                                            <td className="py-3 px-4 text-right font-mono font-bold text-slate-700">
                                              {formatNum(r.quantity, "PRODUCT")}{" "}
                                              <span className="text-xs text-slate-400 font-sans">
                                                {r.unit}
                                              </span>
                                            </td>
                                            <td className="py-3 px-4 text-right font-mono font-bold text-slate-700">
                                              ${formatNum(r.price, "PRODUCT")}
                                            </td>
                                          </tr>
                                        ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 mt-8">
                  <div className="flex flex-col gap-5 h-full">
                    <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-2xs p-6 md:p-7 flex flex-col flex-1">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                        單據備註事項
                      </label>
                      <textarea
                        value={documentNote}
                        disabled={!vendorData.id}
                        onChange={(e) => setDocumentNote(e.target.value)}
                        placeholder="填寫客戶訂購單備註..."
                        className="w-full min-h-[100px] bg-slate-50/70 border border-slate-200/90 rounded-2xl p-4 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none resize-none text-sm font-medium transition-all flex-1 text-slate-800 disabled:opacity-60"
                      />
                    </div>

                    <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-2xs p-6 md:p-7 flex flex-col flex-1">
                      <label className="block text-xs font-bold uppercase tracking-wider text-amber-600 mb-3">
                        包裝單備註事項
                      </label>
                      <textarea
                        value={packageOrderNote}
                        disabled={!vendorData.id}
                        onChange={(e) => setPackageOrderNote(e.target.value)}
                        placeholder="填寫包裝單專屬備註（轉生產單時將寫入 PackageOrder.note）..."
                        className="w-full min-h-[100px] bg-amber-50/40 border border-amber-200/80 rounded-2xl p-4 focus:bg-white focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 outline-none resize-none text-sm font-medium transition-all flex-1 text-slate-800 disabled:opacity-60"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {orderItems.length > 0 && (
              <div className="bg-white p-6 md:p-8 lg:p-10 rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 mb-8 animate-in fade-in slide-in-from-bottom-3 duration-300 w-full">
                <h3 className="text-base md:text-lg font-bold text-slate-900 tracking-tight mb-6 border-b border-slate-100 pb-4 flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200/60">
                    <Database size={16} strokeWidth={2.4} />
                  </span>
                  <span>3. 底層物料庫存分配</span>
                </h3>
                {formItems.map((fItem, index) => {
                  if (!fItem.product_id || Number(fItem.quantity) <= 0)
                    return null;

                  const selectedMat = materials.find(
                    (m) => String(m.id) === String(fItem.product_id),
                  );

                  const isInHouseItem = Boolean(
                    selectedMat &&
                    selectedMat.type === "PRODUCT" &&
                    selectedMat.is_in_house,
                  );

                  if (isInHouseItem) {
                    const stockBatches = getProductStockBatches(
                      fItem.product_id,
                      fItem.quantity,
                    );
                    const totalAllocated = stockBatches.reduce(
                      (sum, b) => sum + (parseFloat(b.used) || 0),
                      0,
                    );

                    return (
                      <div
                        key={fItem.id}
                        className="mb-8 border border-slate-200/80 rounded-[24px] overflow-hidden shadow-2xs bg-white"
                      >
                        <div className="bg-slate-50/70 px-5 md:px-6 py-4 border-b border-slate-200/70 flex flex-wrap items-center gap-3">
                          <span className="bg-blue-600 text-white text-xs tracking-wide px-3 py-1 rounded-full font-bold whitespace-nowrap">
                            明細列 {index + 1}
                          </span>
                          <span className="font-bold text-slate-900 truncate text-lg md:text-xl">
                            {fItem.product_name}
                          </span>
                          <span className="ml-auto text-xs font-bold px-3.5 py-1 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200/80">
                            已分配 {formatNum(totalAllocated, "PRODUCT")}{" "}
                            {fItem.unit}
                          </span>
                          <span className="text-slate-700 font-mono font-bold text-sm md:text-base whitespace-nowrap bg-white px-3.5 py-1 rounded-full border border-slate-200/80">
                            {fItem.quantity} {fItem.unit}
                          </span>
                        </div>

                        <div className="p-5 md:p-7 bg-slate-50/40">
                          <div className="mb-4 flex justify-between items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-800">
                              📦 廠內自製成品批號選擇（直接扣除現有庫存）
                            </span>
                            <span className="text-xs font-semibold text-slate-500 bg-white px-3 py-1 rounded-full border border-slate-200/80">
                              需求量：{fItem.quantity} {fItem.unit}
                            </span>
                          </div>

                          {stockBatches.length > 0 ? (
                            <div className="flex overflow-x-auto gap-4 pb-2 custom-scrollbar">
                              {stockBatches.map((b) => (
                                <div
                                  key={b.id}
                                  className="w-[82vw] sm:w-[320px] md:w-[340px] flex-shrink-0"
                                >
                                  <BatchRow
                                    orderId={fItem.id}
                                    matId={fItem.product_id}
                                    batch={b}
                                    batches={batches}
                                    matType="PRODUCT"
                                    unit={fItem.unit}
                                    onSave={(ordId, mId, bId, val) => {
                                      setAllocations((prev) => {
                                        const curr = prev[ordId] || {
                                          _base_qty:
                                            Number(fItem.quantity) || 0,
                                          _productId: fItem.product_id,
                                          [mId]: {
                                            materialName: fItem.product_name,
                                            unit: fItem.unit,
                                            type: "PRODUCT",
                                            code: fItem.product_code,
                                            requiredQty:
                                              Number(fItem.quantity) || 0,
                                            maxQty:
                                              (Number(fItem.quantity) || 0) *
                                              USEAGE_THRESHOLD,
                                            batches: stockBatches,
                                          },
                                        };
                                        const targetMat = curr[mId] || {
                                          batches: stockBatches,
                                        };
                                        const nextBatches = (
                                          targetMat.batches || stockBatches
                                        ).map((itemB) =>
                                          String(itemB.id) === String(bId)
                                            ? { ...itemB, used: val }
                                            : itemB,
                                        );
                                        return {
                                          ...prev,
                                          [ordId]: {
                                            ...curr,
                                            [mId]: {
                                              ...targetMat,
                                              batches: nextBatches,
                                            },
                                          },
                                        };
                                      });
                                      showAlert(
                                        "成功",
                                        "已更新成品批號用量",
                                        "success",
                                      );
                                    }}
                                  />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="p-8 text-center text-amber-800 bg-amber-50/90 border border-amber-200/80 rounded-2xl text-sm font-bold">
                              此廠內自製成品目前無可用庫存批號，請先至「成品預存庫存」建立批號庫存。
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }
                  const rowOrderItems = orderItems.filter((item) =>
                    String(item.id).startsWith(fItem.id),
                  );
                  if (rowOrderItems.length === 0) return null;
                  const activeTabId = activeTabIds[fItem.id];

                  return (
                    <div
                      key={fItem.id}
                      className="mb-8 border border-slate-200/80 rounded-[24px] overflow-hidden shadow-2xs bg-white"
                    >
                      <div className="bg-slate-50/70 px-5 md:px-6 py-4 border-b border-slate-200/70 flex flex-wrap items-center gap-3">
                        <span className="bg-blue-600 text-white text-xs tracking-wide px-3 py-1 rounded-full font-bold whitespace-nowrap">
                          明細列 {index + 1}
                        </span>
                        <span className="font-bold text-slate-900 truncate text-lg md:text-xl">
                          {fItem.product_name}
                        </span>
                        <span className="text-slate-700 font-mono font-bold text-sm md:text-base whitespace-nowrap bg-white px-3.5 py-1 rounded-full border border-slate-200/80 ml-auto">
                          {fItem.quantity} {fItem.unit}
                        </span>
                      </div>
                      <div className="flex overflow-x-auto border-b border-slate-200/70 custom-scrollbar bg-white px-4 pt-3 gap-1">
                        {rowOrderItems.map((item) => {
                          let hasShortage = false;
                          if (allocations[item.id]) {
                            hasShortage = Object.keys(allocations[item.id])
                              .filter(
                                (k) => k !== "_base_qty" && k !== "_productId",
                              )
                              .some((k) => {
                                const matData = allocations[item.id][k];
                                return (
                                  matData.isShortage && matData.type !== "SEMI"
                                );
                              });
                          }
                          const isChild = String(item.id).includes("-");
                          const isActive = activeTabId === item.id;
                          return (
                            <div
                              key={item.id}
                              className={`flex items-center gap-2 px-4 md:px-5 py-3 border-b-[2.5px] cursor-pointer transition-all whitespace-nowrap rounded-t-xl ${
                                isActive
                                  ? "border-blue-600 text-blue-700 bg-blue-50/50 font-bold"
                                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50 font-semibold"
                              }`}
                              onClick={() =>
                                setActiveTabIds((prev) => ({
                                  ...prev,
                                  [fItem.id]: item.id,
                                }))
                              }
                            >
                              <TypeTag type={item.type} />
                              <span
                                className={`text-sm md:text-base font-bold ${hasShortage ? "text-rose-600" : ""}`}
                              >
                                {item.name}
                              </span>
                              {hasShortage && " ⚠️"}
                            </div>
                          );
                        })}
                      </div>
                      {activeTabId && (
                        <div className="p-5 md:p-7 bg-slate-50/40">
                          <MaterialAllocationList
                            itemId={activeTabId}
                            mrpId={fItem.product_id}
                            allocations={allocations}
                            materials={materials}
                            boms={boms}
                            batches={batches}
                            expandedMaterials={expandedMaterials}
                            toggleMaterialExpanded={toggleMaterialExpanded}
                            handleBatchUsageSave={handleBatchUsageSave}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="mt-8 flex justify-end items-center border-t border-slate-100 pt-6">
                  <button
                    onClick={handleOpenPreview}
                    disabled={
                      !vendorData.name ||
                      isSubmitting ||
                      orderItems.length === 0 ||
                      hasAnyAdditiveErrorInDraft
                    }
                    className="w-full sm:w-auto px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-full shadow-[0_6px_16px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed text-base active:scale-95"
                  >
                    <FileText size={20} strokeWidth={2.5} /> 預覽並建立訂單
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6 animate-in fade-in">
            <div className="bg-white rounded-[24px] shadow-2xs border border-slate-200/80 overflow-hidden p-5 md:p-6 flex flex-col sm:flex-row gap-4 items-center w-full">
              <div className="relative w-full sm:w-72 md:w-80">
                <Search
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  size={17}
                />
                <input
                  type="text"
                  placeholder="搜尋客戶名稱"
                  value={filterVendor}
                  onChange={(e) => setFilterVendor(e.target.value)}
                  className="w-full h-11 pl-11 pr-4 bg-slate-50/80 border border-slate-200/90 rounded-xl text-sm font-medium focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 focus:outline-none transition-all text-slate-800"
                />
              </div>
              <div className="relative w-full sm:w-72 md:w-80">
                <Search
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  size={17}
                />
                <input
                  type="text"
                  placeholder="搜尋產品名稱"
                  value={filterProduct}
                  onChange={(e) => setFilterProduct(e.target.value)}
                  className="w-full h-11 pl-11 pr-4 bg-slate-50/80 border border-slate-200/90 rounded-xl text-sm font-medium focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 focus:outline-none transition-all text-slate-800"
                />
              </div>
            </div>

            {groupedMrpPlans.length > 0 ? (
              groupedMrpPlans.map((group) => {
                const groupHasShortage = group.plans.some((d) =>
                  doesPlanOrChildrenHaveShortage(d),
                );
                const groupHasAdditiveError = group.plans.some(
                  (d) => mrpAdditiveErrors[d.frontend_temp_id || d.id],
                );
                const allConverted = group.plans.every(
                  (d) => d.status.toUpperCase() !== "PENDING",
                );
                const vInfo = group.vendorInfo || {};
                const groupChangeoverFee = Number(vInfo.changeover_fee || 0);
                const groupShippingFee = Number(vInfo.shipping_fee || 0);
                const groupPackageNote = (
                  vInfo.package_order_note || ""
                ).trim();

                return (
                  <div
                    key={group.batchId}
                    className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden mb-7"
                  >
                    <div className="bg-slate-50/70 border-b border-slate-200/70 px-5 md:px-6 py-4 md:py-5 space-y-3.5">
                      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="bg-blue-50 p-2.5 rounded-full border border-blue-200/70 text-blue-600">
                            <ReceiptText size={18} strokeWidth={2.5} />
                          </div>
                          <span className="font-extrabold text-slate-900 text-base md:text-lg">
                            {vInfo.name || "未知"}
                          </span>
                          <span className="text-slate-500 font-medium text-xs bg-white px-3 py-1 rounded-full border border-slate-200/80">
                            {new Date(group.createdAt).toLocaleString()}
                          </span>
                          <span className="text-blue-700 text-xs tracking-wide font-bold bg-blue-50 px-3 py-1 rounded-full border border-blue-200/80">
                            共 {group.plans.length} 筆
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2.5 w-full lg:w-auto">
                          {group.plans.length > 1 && (
                            <>
                              <button
                                onClick={(e) => handlePreviewBatch(group, e)}
                                className="px-4 py-2 bg-white text-blue-600 border border-blue-200/90 rounded-full hover:bg-blue-50 transition-colors text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                              >
                                <FileText size={15} strokeWidth={2.4} />{" "}
                                全部預覽
                              </button>
                              <button
                                onClick={(e) => handlePrintBatch(group, e)}
                                className="px-4 py-2 bg-white text-slate-700 border border-slate-200/90 rounded-full hover:bg-slate-50 transition-colors text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                              >
                                <Printer size={15} strokeWidth={2.4} /> 全部列印
                              </button>
                            </>
                          )}
                          {!allConverted ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                if (
                                  groupHasShortage ||
                                  groupHasAdditiveError ||
                                  isSubmitting
                                ) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  return;
                                }
                                handleBatchConvertToProduction(group, e);
                              }}
                              disabled={
                                groupHasShortage ||
                                groupHasAdditiveError ||
                                isSubmitting
                              }
                              className="px-4 py-2 bg-emerald-600 text-white border border-emerald-600 rounded-full hover:bg-emerald-700 transition-colors text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                            >
                              <PackageCheck size={15} strokeWidth={2.4} />{" "}
                              全部轉生產單
                            </button>
                          ) : (
                            <button
                              disabled
                              className="px-4 py-2 bg-slate-100 text-slate-400 border border-slate-200/80 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                            >
                              <PackageCheck size={15} strokeWidth={2.4} />{" "}
                              已全數轉換
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 補回：MRP 基本資料摘要列 */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                        <div className="bg-white/90 border border-slate-200/80 rounded-2xl px-3.5 py-2.5">
                          <span className="text-slate-400 font-semibold block">
                            客戶代號 / 統編
                          </span>
                          <span className="font-mono font-bold text-slate-800">
                            {vInfo.code || "-"} / {vInfo.tax_id || "-"}
                          </span>
                        </div>
                        <div className="bg-white/90 border border-slate-200/80 rounded-2xl px-3.5 py-2.5">
                          <span className="text-slate-400 font-semibold block">
                            物流 / 預計出貨日
                          </span>
                          <span className="font-bold text-slate-800">
                            {vInfo.logistics || "-"} ·{" "}
                            <span className="font-mono">
                              {vInfo.shipping_date || "-"}
                            </span>
                          </span>
                        </div>
                        <div className="bg-white/90 border border-slate-200/80 rounded-2xl px-3.5 py-2.5">
                          <span className="text-slate-400 font-semibold block">
                            換線處理費
                          </span>
                          <span className="font-mono font-extrabold text-slate-900">
                            NT$ {groupChangeoverFee.toLocaleString()}
                          </span>
                        </div>
                        <div className="bg-white/90 border border-slate-200/80 rounded-2xl px-3.5 py-2.5">
                          <span className="text-slate-400 font-semibold block">
                            運費
                          </span>
                          <span className="font-mono font-extrabold text-slate-900">
                            NT$ {groupShippingFee.toLocaleString()}
                          </span>
                        </div>
                        <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl px-3.5 py-2.5">
                          <span className="text-amber-700 font-semibold block">
                            包裝單備註
                          </span>
                          <span className="font-semibold text-amber-950 line-clamp-1">
                            {groupPackageNote || "-"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto p-4 md:p-6 bg-white">
                      <div className="rounded-2xl border border-slate-200/80 overflow-hidden bg-white shadow-2xs">
                        <table className="w-full text-left border-collapse whitespace-nowrap">
                          <thead className="bg-slate-50/80 border-b border-slate-200/80 text-xs text-slate-400 font-bold uppercase tracking-wider">
                            <tr>
                              <th className="py-3.5 px-4 md:px-5 w-12 text-center"></th>
                              <th className="py-3.5 px-4 md:px-5">產品名稱</th>
                              <th className="py-3.5 px-4 md:px-5">狀態</th>
                              <th className="py-3.5 px-4 md:px-5 text-right w-40 md:w-48">
                                需求量
                              </th>
                              <th className="py-3.5 px-4 md:px-5 text-right w-auto">
                                操作
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm bg-white">
                            {group.plans.map((d) => {
                              const isExpanded = expandedMrpIds.includes(d.id);
                              const displayId = d.frontend_temp_id || d.id;
                              const hasShortage =
                                doesPlanOrChildrenHaveShortage(d);
                              const hasAdditiveError =
                                mrpAdditiveErrors[displayId];
                              const planVendorInfo = d.vendor_info || {};
                              const planPackageNote = (
                                planVendorInfo.package_order_note ||
                                groupPackageNote ||
                                ""
                              ).trim();
                              const isPending =
                                String(d.status || "").toUpperCase() ===
                                "PENDING";

                              return (
                                <React.Fragment key={d.id}>
                                  <tr
                                    ref={(el) => {
                                      if (el) rowRefs.current[d.id] = el;
                                    }}
                                    className={`scroll-mt-5 hover:bg-blue-50/30 cursor-pointer transition-colors group ${isExpanded ? "bg-blue-50/30" : ""}`}
                                    onClick={() => toggleMrpExpanded(d.id)}
                                  >
                                    <td className="py-4 px-4 md:px-5 text-center text-slate-400 text-xs font-bold group-hover:text-blue-600 transition-colors">
                                      <span
                                        className={`inline-flex w-6 h-6 items-center justify-center rounded-full bg-slate-100/80 transition-transform duration-200 ${
                                          isExpanded ? "rotate-90" : ""
                                        }`}
                                      >
                                        ▶
                                      </span>
                                    </td>
                                    <td className="py-4 px-4 md:px-5">
                                      <div className="flex items-center gap-2.5 flex-wrap">
                                        <span className="font-bold text-slate-900 text-sm md:text-base group-hover:text-blue-600 transition-colors">
                                          {d.product_name}
                                        </span>
                                        {hasShortage && (
                                          <span className="text-rose-700 text-xs tracking-wide font-bold bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200/80">
                                            ⚠️ 缺料
                                          </span>
                                        )}
                                        {hasAdditiveError && (
                                          <span className="text-rose-700 text-xs tracking-wide font-bold bg-rose-100 px-2.5 py-0.5 rounded-full border border-rose-200">
                                            ⚠️ 法規超標
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-4 px-4 md:px-5">
                                      <span
                                        className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                                          isPending
                                            ? "bg-amber-50 text-amber-800 border-amber-200/80"
                                            : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                                        }`}
                                      >
                                        {isPending ? "待轉換" : "已轉換"}
                                      </span>
                                    </td>
                                    <td className="py-4 px-4 md:px-5 text-right text-slate-900 font-extrabold font-mono text-sm md:text-base">
                                      {formatNum(d.required_qty, "PRODUCT")}{" "}
                                      <span className="text-slate-400 font-semibold text-xs ml-1">
                                        {d.unit}
                                      </span>
                                    </td>
                                    <td
                                      className="py-4 px-4 md:px-5 text-right whitespace-nowrap"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <div className="flex flex-nowrap items-center justify-end gap-1.5 md:gap-2">
                                        <button
                                          onClick={(e) =>
                                            handlePreviewOrder(d, e)
                                          }
                                          className="px-3 py-1.5 bg-white text-blue-600 border border-blue-200/90 rounded-full hover:bg-blue-50 transition-all text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                                        >
                                          <FileText
                                            size={13}
                                            strokeWidth={2.4}
                                          />{" "}
                                          預覽
                                        </button>
                                        <button
                                          onClick={(e) =>
                                            handlePrintOrder(d, e)
                                          }
                                          className="px-3 py-1.5 bg-white text-slate-700 border border-slate-200/90 rounded-full hover:bg-slate-50 transition-all text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                                        >
                                          <Printer
                                            size={13}
                                            strokeWidth={2.4}
                                          />{" "}
                                          列印
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            if (
                                              hasShortage ||
                                              hasAdditiveError ||
                                              isSubmitting ||
                                              !isPending
                                            ) {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              return;
                                            }
                                            handleConvertToProduction(d.id, e);
                                          }}
                                          disabled={
                                            hasShortage ||
                                            hasAdditiveError ||
                                            isSubmitting ||
                                            !isPending
                                          }
                                          className="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200/90 rounded-full hover:bg-emerald-600 hover:text-white transition-all font-semibold text-xs disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                                        >
                                          轉生產單
                                        </button>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteDraft(d.id);
                                          }}
                                          className="px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-200/90 rounded-full hover:bg-rose-600 hover:text-white transition-all font-semibold text-xs disabled:opacity-40 whitespace-nowrap"
                                          disabled={isSubmitting}
                                        >
                                          刪除
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                  {isExpanded && (
                                    <tr>
                                      <td
                                        colSpan="5"
                                        className="p-0 bg-slate-50/60 border-b border-slate-200/80"
                                      >
                                        <div className="w-0 min-w-full">
                                          <div className="p-5 md:p-6 w-full max-w-full overflow-hidden">
                                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4 flex items-center gap-2">
                                              <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                              原料批號細節
                                            </h4>
                                            <MaterialAllocationList
                                              itemId={displayId}
                                              mrpId={d.mrp_id}
                                              mrpPlans={mrpPlans}
                                              allocations={allocations}
                                              materials={materials}
                                              boms={boms}
                                              batches={batches}
                                              expandedMaterials={
                                                expandedMaterials
                                              }
                                              toggleMaterialExpanded={
                                                toggleMaterialExpanded
                                              }
                                              handleBatchUsageSave={
                                                handleBatchUsageSave
                                              }
                                              handlePreviewOrder={
                                                handlePreviewOrder
                                              }
                                              handlePrintOrder={
                                                handlePrintOrder
                                              }
                                              handleConvertToProduction={
                                                handleConvertToProduction
                                              }
                                              handleDeleteDraft={
                                                handleDeleteDraft
                                              }
                                              isSubmitting={isSubmitting}
                                              mrpAdditiveErrors={
                                                mrpAdditiveErrors
                                              }
                                            />
                                          </div>

                                          {mrpPlans
                                            .filter((p) => {
                                              if (p.parent_id !== d.mrp_id)
                                                return false;
                                              try {
                                                const info =
                                                  typeof p.batch_inventory_info ===
                                                  "string"
                                                    ? JSON.parse(
                                                        p.batch_inventory_info,
                                                      )
                                                    : p.batch_inventory_info;
                                                if (Array.isArray(info)) {
                                                  return info.some(
                                                    (i) =>
                                                      i.is_pack === 1 ||
                                                      i.is_pack === true ||
                                                      i.type === "PACKAGING",
                                                  );
                                                } else if (
                                                  info &&
                                                  typeof info === "object"
                                                ) {
                                                  return Object.values(
                                                    info,
                                                  ).some(
                                                    (i) =>
                                                      i &&
                                                      (i.is_pack === 1 ||
                                                        i.is_pack === true ||
                                                        i.type === "PACKAGING"),
                                                  );
                                                }
                                              } catch (e) {}
                                              return false;
                                            })
                                            .map((packPlan) => (
                                              <div
                                                key={packPlan.id}
                                                className="p-5 md:p-6 border-t border-slate-200/80 bg-amber-50/25 w-full max-w-full overflow-hidden"
                                              >
                                                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-4 flex items-center gap-2">
                                                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                                  包材批號細節
                                                </h4>
                                                <MaterialAllocationList
                                                  itemId={
                                                    packPlan.frontend_temp_id ||
                                                    packPlan.id
                                                  }
                                                  mrpId={packPlan.mrp_id}
                                                  mrpPlans={mrpPlans}
                                                  allocations={allocations}
                                                  materials={materials}
                                                  boms={boms}
                                                  batches={batches}
                                                  expandedMaterials={
                                                    expandedMaterials
                                                  }
                                                  toggleMaterialExpanded={
                                                    toggleMaterialExpanded
                                                  }
                                                  handleBatchUsageSave={
                                                    handleBatchUsageSave
                                                  }
                                                  readyOnly={true}
                                                />
                                              </div>
                                            ))}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="bg-white p-16 md:p-20 text-center text-slate-400 rounded-[28px] shadow-2xs border border-slate-200/80">
                <FileText
                  size={52}
                  strokeWidth={1.5}
                  className="mx-auto mb-4 text-slate-300"
                />
                <p className="text-lg font-bold text-slate-600">
                  目前無任何需求單草稿
                </p>
                <p className="text-sm font-medium mt-2 text-slate-400">
                  請至上方「新增訂購單」分頁建立
                </p>
              </div>
            )}
          </div>
        )}

        {isPreviewModalOpen && previewData && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 md:p-6 print:static print:block print:bg-transparent print:p-0 print:backdrop-blur-none">
            <div className="bg-slate-50 max-w-[1000px] w-full max-h-[90vh] rounded-[28px] shadow-2xl flex flex-col overflow-hidden border border-slate-200/80">
              <div className="bg-white/90 backdrop-blur-xl border-b border-slate-200/80 px-6 py-5 flex justify-between items-center z-10 shrink-0">
                <h3 className="text-lg md:text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
                  <FileText className="text-blue-600" size={22} />{" "}
                  客戶訂貨單預覽
                </h3>
                <button
                  onClick={() => setIsPreviewModalOpen(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100/80 text-slate-500 hover:text-rose-600 hover:bg-rose-50 text-xl leading-none transition-colors"
                >
                  &times;
                </button>
              </div>
              <div className="overflow-y-auto p-4 md:p-8 flex-1 bg-slate-100/60">
                <div
                  className="bg-white shadow-lg mx-auto ring-1 ring-black/5 rounded-2xl overflow-hidden"
                  style={{ minWidth: "800px" }}
                >
                  <CustomerOrderTemplate order={previewData} />
                </div>
              </div>
              <div className="bg-white border-t border-slate-200/80 px-6 py-4 md:py-5 flex flex-wrap justify-between items-center gap-3 shrink-0">
                <button
                  onClick={handlePrintPreview}
                  className="px-6 py-2.5 bg-slate-100/90 text-slate-700 font-semibold rounded-full hover:bg-slate-200/80 transition-colors flex items-center gap-2 border border-slate-200/80 text-sm"
                >
                  <Printer size={18} strokeWidth={2.4} /> 列印預覽
                </button>
                <div className="flex gap-3">
                  <button
                    onClick={() => setIsPreviewModalOpen(false)}
                    className="px-6 py-2.5 bg-white text-slate-700 font-semibold rounded-full hover:bg-slate-50 transition-colors border border-slate-200/90 text-sm"
                  >
                    {previewData?.isPreview ? "取消建立" : "關閉預覽"}
                  </button>
                  {previewData?.isPreview && (
                    <button
                      onClick={handleConfirmSaveOrder}
                      disabled={isSubmitting}
                      className="px-7 py-2.5 bg-blue-600 text-white font-bold rounded-full hover:bg-blue-700 shadow-sm active:scale-95 transition-all disabled:opacity-50 disabled:shadow-none flex items-center gap-2 text-sm"
                    >
                      {isSubmitting ? "處理中..." : "確認建立單據"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
        <CustomDialog
          isOpen={dialog.isOpen}
          type={dialog.type}
          status={dialog.status}
          title={dialog.title}
          message={dialog.message}
          onClose={closeDialog}
          onConfirm={dialog.onConfirm}
        />
      </div>
      {printData && <CustomerOrderPrintTemplate data={printData} />}
    </>
  );
};

export default RequirementOrderPage;
