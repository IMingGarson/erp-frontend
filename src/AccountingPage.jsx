import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Trash2,
  Factory,
  Plus,
  Edit2,
  Wallet,
  Receipt,
  FileText,
  Landmark,
  CreditCard,
  CalendarDays,
  AlertCircle,
  ChevronDown,
  CheckSquare,
  Square,
  Banknote,
  ArrowRightLeft,
  Printer,
  RefreshCw,
  Loader2,
  ExternalLink,
  Lock,
} from "lucide-react";
import CustomDialog from "./components/customDialog";
import { fetchWithAuth } from "./utils/fetchWithAuth";

const DISPOSAL_LABEL_MAP = {
  NONE: "無",
  SCRAP: "報廢",
  ZERO: "歸零",
  DISABLE: "停用",
};

// ==========================================
// 輔助函數
// ==========================================
const formatMoney = (val) => {
  if (val === null || val === undefined || val === "") return "0";
  const num = parseFloat(val);
  return isNaN(num)
    ? "0"
    : num.toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });
};

const formatLocalDate = (d) => {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const getFirstDayOfPrevMonth = () => {
  const d = new Date();
  return formatLocalDate(new Date(d.getFullYear(), d.getMonth() - 1, 1));
};

const getFifthDayOfCurrentMonth = () => {
  const d = new Date();
  return formatLocalDate(new Date(d.getFullYear(), d.getMonth(), 5));
};

const extractArrayData = (json) => {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.data)) return json.data;
  if (json && Array.isArray(json.results)) return json.results;
  return [];
};

const formatReturnItemsDisplay = (items) => {
  if (!Array.isArray(items) || items.length === 0) return "-";
  return items
    .map((it) => {
      if (typeof it === "string") return it;
      const name = it.product_name || it.name || "";
      const spec = it.spec ? `(${it.spec})` : "";
      return `${name}${spec}`.trim();
    })
    .filter(Boolean)
    .join("、");
};

const extractYearMonth = (dateLike) => {
  if (!dateLike) return "";
  const m = String(dateLike)
    .trim()
    .match(/^(\d{4}-\d{2})/);
  return m ? m[1] : "";
};

const getRecordGroupMonth = (record) => {
  if (!record) return "UNKNOWN";
  if (record.return_type) {
    return (
      extractYearMonth(record.return_date) ||
      extractYearMonth(record.created_at) ||
      extractYearMonth(record.note_date) ||
      "UNKNOWN"
    );
  }
  return (
    extractYearMonth(record.created_at) ||
    extractYearMonth(record.note_date) ||
    "UNKNOWN"
  );
};

const isDateInRange = (dateStr, startStr, endStr) => {
  if (!dateStr) return false;
  const normalized = String(dateStr).slice(0, 10);
  if (startStr && normalized < startStr) return false;
  if (endStr && normalized > endStr) return false;
  return true;
};

const STATUS_BADGE_MAP = {
  UNPAID: {
    label: "未付款",
    className: "bg-rose-50/90 text-rose-700 border-rose-200/80",
  },
  PARTIAL: {
    label: "仍欠款",
    className: "bg-amber-50/90 text-amber-800 border-amber-200/80",
  },
  PAID: {
    label: "已付款",
    className: "bg-emerald-50/90 text-emerald-700 border-emerald-200/80",
  },
};

// ==========================================
// 客製化下拉選單 (共用元件)
// ==========================================
const CustomSelect = ({
  value,
  onChange,
  options,
  placeholder = "請選擇...",
  disabled = false,
  className = "",
  menuClassName = "",
  searchable = false,
  searchPlaceholder = "搜尋名稱或代號...",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const selectRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (selectRef.current && !selectRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedOption = options.find(
    (opt) => String(opt.value) === String(value),
  );

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchTerm.trim()) return options;
    const kw = searchTerm.trim().toLowerCase();
    return options.filter((opt) => {
      const labelMatch = String(opt.label || "")
        .toLowerCase()
        .includes(kw);
      const nameMatch = String(opt.name || "")
        .toLowerCase()
        .includes(kw);
      const codeMatch = String(opt.code || "")
        .toLowerCase()
        .includes(kw);
      return labelMatch || nameMatch || codeMatch;
    });
  }, [options, searchable, searchTerm]);

  return (
    <div className={`relative ${className}`} ref={selectRef}>
      <div
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => {
            const next = !prev;
            if (!next) setSearchTerm("");
            return next;
          });
        }}
        className={`w-full flex justify-between items-center px-4 py-2.5 bg-white border border-slate-200/90 rounded-xl text-sm font-semibold transition-all shadow-2xs ${
          disabled
            ? "bg-slate-100/80 text-slate-400 cursor-not-allowed"
            : "cursor-pointer hover:border-slate-300 text-slate-900"
        } ${isOpen ? "ring-4 ring-blue-500/10 border-blue-500" : ""}`}
      >
        <span
          className={`truncate ${selectedOption ? "text-slate-900" : "text-slate-400"}`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={16}
          className={`text-slate-400 transition-transform flex-shrink-0 ml-2 ${isOpen ? "rotate-180 text-blue-600" : ""}`}
        />
      </div>
      {isOpen && !disabled && (
        <div
          className={`absolute z-[100] top-[calc(100%+6px)] left-0 min-w-full w-80 bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-[0_12px_32px_rgba(15,23,42,0.12)] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150 ${menuClassName}`}
        >
          {searchable && (
            <div
              className="p-2.5 border-b border-slate-100 bg-slate-50/70"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="text"
                autoFocus
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full px-3.5 py-2 bg-white border border-slate-200/90 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
              />
            </div>
          )}
          <div className="max-h-60 overflow-y-auto p-1.5 custom-scrollbar">
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt) => (
                <div
                  key={opt.value}
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                    setSearchTerm("");
                  }}
                  className={`px-3.5 py-2.5 text-sm font-semibold rounded-xl cursor-pointer transition-colors ${
                    String(value) === String(opt.value)
                      ? "bg-blue-50/90 text-blue-700 font-bold"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </div>
              ))
            ) : (
              <div className="px-4 py-4 text-xs font-semibold text-slate-400 text-center">
                查無符合的對象
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const DeliveryNoteAnomalyVerticalCard = ({ dn }) => {
  const netGrandTotal = parseFloat(dn.grand_total || 0);
  const retAmt = parseFloat(dn.return_amount || 0);
  const paidAmt = parseFloat(dn.paid_amount || 0);
  const unpaidAmt = parseFloat(dn.unpaid_amount || 0);

  const shipQty = parseFloat(dn.quantity || 0);
  const returnQty = parseFloat(dn.return_qty || 0);
  const netShipQty = Math.max(shipQty - returnQty, 0);
  const unitLabel = dn.unit || "KG";

  const hasExplicitOriginal =
    dn.original_grand_total !== undefined && dn.original_grand_total !== null;
  const isUnpaidFullVoid =
    !hasExplicitOriginal &&
    netGrandTotal === 0 &&
    paidAmt === 0 &&
    Boolean(dn.return_type);

  const originalAmount = hasExplicitOriginal
    ? parseFloat(dn.original_grand_total || 0)
    : isUnpaidFullVoid
      ? null
      : netGrandTotal + retAmt;

  const deductedAmount =
    dn.deducted_amount !== undefined && dn.deducted_amount !== null
      ? parseFloat(dn.deducted_amount || 0)
      : isUnpaidFullVoid
        ? null
        : retAmt;

  const isReturn = dn.return_type === "RETURN";
  const typeLabel = isReturn ? "退貨異動" : "銷貨折讓";
  const itemsText = formatReturnItemsDisplay(dn.return_items);

  return (
    <div className="bg-gradient-to-br from-rose-50/60 via-white to-amber-50/40 border border-rose-200/80 rounded-2xl p-4 shadow-2xs">
      <div className="flex flex-col lg:flex-row justify-between items-start gap-5">
        {/* 左側：異動資訊與品項明細 */}
        <div className="space-y-2 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                isReturn
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {typeLabel}
            </span>
            {dn.return_date && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-white text-slate-600 border border-slate-200/80">
                異動日 {dn.return_date}
              </span>
            )}
          </div>

          <div className="text-xs text-slate-700 space-y-1">
            {itemsText !== "-" && (
              <div>
                <span className="text-slate-400 font-semibold mr-1.5">
                  異動品項：
                </span>
                <span className="font-bold text-slate-900">{itemsText}</span>
              </div>
            )}
            {dn.return_detail && (
              <div>
                <span className="text-slate-400 font-semibold mr-1.5">
                  異常明細：
                </span>
                <span className="font-semibold text-rose-700">
                  {dn.return_detail}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 右側：數量直式算式 + 金額直式算式並排 */}
        <div className="w-full lg:w-auto grid grid-cols-1 sm:grid-cols-2 gap-3.5 shrink-0 items-stretch">
          {/* 退回貨物數量直式算式 */}
          <div className="w-full sm:w-[250px] bg-white/95 rounded-xl border border-amber-200/80 px-4 py-3 font-mono text-xs shadow-2xs flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex justify-between items-center py-1 text-slate-600">
                <span className="font-sans font-semibold text-slate-500">
                  原出貨數量
                </span>
                <span className="font-bold text-slate-900">
                  {formatMoney(shipQty)} {unitLabel}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 text-rose-600">
                <span className="font-sans font-semibold">退回數量</span>
                <span className="font-bold">
                  −{formatMoney(returnQty)} {unitLabel}
                </span>
              </div>
            </div>

            <div>
              <div className="border-t border-slate-200 my-1" />
              <div className="flex justify-between items-center pt-1">
                <span className="font-sans font-extrabold text-slate-800">
                  淨出貨數量
                </span>
                <span className="font-extrabold text-sm text-amber-800">
                  {formatMoney(netShipQty)} {unitLabel}
                </span>
              </div>
            </div>
          </div>

          {/* 金額直式算式 */}
          <div className="w-full sm:w-[270px] bg-white/95 rounded-xl border border-slate-200/90 px-4 py-3 font-mono text-xs shadow-2xs flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex justify-between items-center py-1 text-slate-600">
                <span className="font-sans font-semibold text-slate-500">
                  銷售金額
                </span>
                <span className="font-bold text-slate-900">
                  {originalAmount !== null
                    ? `$${formatMoney(originalAmount)}`
                    : "未付款全額作廢"}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 text-emerald-600">
                <span className="font-sans font-semibold">實收沖銷金額</span>
                <span className="font-bold">−${formatMoney(paidAmt)}</span>
              </div>

              <div className="border-t border-slate-200 my-1" />

              <div className="flex justify-between items-center py-1 text-slate-900">
                <span className="font-sans font-bold">淨收款</span>
                <span className="font-extrabold text-sm">
                  ${formatMoney(netGrandTotal)}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 text-rose-600">
                <span className="font-sans font-semibold">
                  {isReturn ? "退貨金額" : "折讓金額"}
                </span>
                <span className="font-bold">
                  {deductedAmount !== null
                    ? `−$${formatMoney(deductedAmount)}`
                    : "全額歸零"}
                </span>
              </div>
            </div>
            <div className="flex justify-between items-center border-t border-double border-slate-200 my-1 pt-1">
              <span className="font-sans font-extrabold text-slate-800">
                尚欠餘額
              </span>
              <span
                className={`font-extrabold text-sm ${
                  unpaidAmt > 0 ? "text-rose-600" : "text-slate-900"
                }`}
              >
                ${formatMoney(unpaidAmt)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// 🌟 正式列印：單一客戶收款對帳單明細表
// ==========================================
const SingleCustomerStatementPrintTemplate = ({
  customerRow,
  startDate,
  endDate,
  debtMap,
}) => {
  if (!customerRow) return null;
  const todayStr = new Date()
    .toLocaleDateString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
    .replace(/\//g, "/");

  const notes = customerRow.delivery_notes || [];

  const groupedMovements = useMemo(() => {
    const groupsMap = {};

    const pushMovement = (mov, fallbackGroupKey) => {
      const effDate = mov.return_date || mov.created_at || mov.note_date;
      if (!isDateInRange(effDate, startDate, endDate)) return;
      const bucketKey =
        mov.group_month ||
        getRecordGroupMonth(mov) ||
        fallbackGroupKey ||
        "UNKNOWN";
      if (!groupsMap[bucketKey]) groupsMap[bucketKey] = [];
      groupsMap[bucketKey].push({ ...mov, group_month: bucketKey });
    };

    if (
      Array.isArray(customerRow.movement_groups) &&
      customerRow.movement_groups.length > 0
    ) {
      customerRow.movement_groups.forEach((grp) => {
        const gKey = grp.group_key || "UNKNOWN";
        (grp.items || []).forEach((mov) => pushMovement(mov, gKey));
      });
    } else {
      notes.forEach((dn) => {
        if (!dn.return_type) return;
        pushMovement(dn, getRecordGroupMonth(dn));
      });
    }

    return Object.entries(groupsMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([groupKey, items]) => {
        const sortedItems = [...items].sort((a, b) => {
          const noteCmp = String(a.note_number || "").localeCompare(
            String(b.note_number || ""),
            undefined,
            { numeric: true },
          );
          if (noteCmp !== 0) return noteCmp;
          return Number(a.id || 0) - Number(b.id || 0);
        });
        return { groupKey, items: sortedItems };
      });
  }, [customerRow, notes, startDate, endDate]);

  const sortedNotes = useMemo(() => {
    return [...notes].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at),
    );
  }, [notes]);

  const { sameMonthMovementsByNoteKey, crossMonthMovementGroups } =
    useMemo(() => {
      const allMovs = [];
      const seenKeys = new Set();

      const addMov = (mov, fallbackGroupKey) => {
        const effDate = mov.return_date || mov.created_at || mov.note_date;
        if (!isDateInRange(effDate, startDate, endDate)) return;
        const movMonth =
          extractYearMonth(mov.return_date) ||
          mov.group_month ||
          getRecordGroupMonth(mov) ||
          fallbackGroupKey ||
          "UNKNOWN";
        const dedupKey = `${mov.id ?? ""}|${mov.note_number ?? ""}|${movMonth}|${mov.return_type ?? ""}`;
        if (seenKeys.has(dedupKey)) return;
        seenKeys.add(dedupKey);
        allMovs.push({ ...mov, _movMonth: movMonth });
      };

      if (
        Array.isArray(customerRow.movement_groups) &&
        customerRow.movement_groups.length > 0
      ) {
        customerRow.movement_groups.forEach((grp) => {
          const gKey = grp.group_key || "UNKNOWN";
          (grp.items || []).forEach((mov) => addMov(mov, gKey));
        });
      } else {
        notes.forEach((dn) => {
          if (!dn.return_type) return;
          addMov(dn, getRecordGroupMonth(dn));
        });
      }

      const noteMonthsByNumber = {};
      sortedNotes.forEach((dn) => {
        const nNum = String(dn.note_number || "");
        const nMonth =
          extractYearMonth(dn.created_at) ||
          extractYearMonth(dn.note_date) ||
          "UNKNOWN";
        if (!noteMonthsByNumber[nNum]) noteMonthsByNumber[nNum] = new Set();
        noteMonthsByNumber[nNum].add(nMonth);
      });

      const sameMonthMap = {};
      const crossMonthGroupsMap = {};

      allMovs.forEach((mov) => {
        const nNum = String(mov.note_number || "");
        const movMonth = mov._movMonth;
        if (
          noteMonthsByNumber[nNum] &&
          noteMonthsByNumber[nNum].has(movMonth)
        ) {
          const pairKey = `${movMonth}__${nNum}`;
          if (!sameMonthMap[pairKey]) sameMonthMap[pairKey] = [];
          sameMonthMap[pairKey].push(mov);
        } else {
          if (!crossMonthGroupsMap[movMonth])
            crossMonthGroupsMap[movMonth] = [];
          crossMonthGroupsMap[movMonth].push(mov);
        }
      });

      const crossGroups = Object.entries(crossMonthGroupsMap)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([groupKey, items]) => ({
          groupKey,
          items: [...items].sort(
            (a, b) => new Date(a.created_at) - new Date(b.created_at),
          ),
        }));

      return {
        sameMonthMovementsByNoteKey: sameMonthMap,
        crossMonthMovementGroups: crossGroups,
      };
    }, [customerRow, notes, sortedNotes, startDate, endDate]);

  const activeMovementRows = useMemo(() => {
    const fromSame = Object.values(sameMonthMovementsByNoteKey).flat();
    const fromCross = crossMonthMovementGroups.flatMap((g) => g.items);
    return [...fromSame, ...fromCross];
  }, [sameMonthMovementsByNoteKey, crossMonthMovementGroups]);

  const getInitialRowAmount = (dn) => {
    if (
      dn.original_grand_total !== undefined &&
      dn.original_grand_total !== null &&
      parseFloat(dn.original_grand_total) > 0
    ) {
      return parseFloat(dn.original_grand_total);
    }
    if (
      dn.original_total_amount !== undefined &&
      dn.original_total_amount !== null &&
      parseFloat(dn.original_total_amount) > 0
    ) {
      return (
        parseFloat(dn.original_total_amount) +
        parseFloat(dn.original_tax_amount || 0)
      );
    }
    const currentGrand = parseFloat(dn.grand_total || 0);
    if (currentGrand > 0) return currentGrand;

    const unitPrice = parseFloat(dn.sales_price || 0);
    const qty = parseFloat(dn.quantity || 0);
    const specStr = String(dn.spec || "");
    const matchPerBox = specStr.match(
      /(\d+(?:\.\d+)?)\s*KG\s*\*\s*(\d+(?:\.\d+)?)/i,
    );
    if (unitPrice > 0 && qty > 0 && matchPerBox) {
      const perBoxKg = parseFloat(matchPerBox[1]) * parseFloat(matchPerBox[2]);
      if (perBoxKg > 0 && String(dn.unit || "").toUpperCase() === "KG") {
        const boxes = Math.round((qty / perBoxKg) * 10000) / 10000;
        return Math.round(boxes * unitPrice);
      }
    }
    return currentGrand;
  };

  let totalSalesNet = 0;
  let totalAllowance = 0;
  let totalReturnAmount = 0;
  let totalTax = customerRow.total_tax_amount || 0;
  let totalPaid = customerRow.total_paid_amount || 0;

  notes.forEach((dn) => {
    const baseTotal = dn.grand_total || 0;
    totalSalesNet += baseTotal;
  });

  activeMovementRows.forEach((mov) => {
    const retAmt = parseFloat(mov.return_amount || 0);
    if (mov.return_type === "ALLOWANCE") {
      totalAllowance += retAmt;
    } else if (mov.return_type === "RETURN") {
      totalReturnAmount += retAmt;
    }
  });

  const unpaid = customerRow.total_unpaid_amount || 0;
  const totalLifetimeDebt = debtMap[customerRow.customer_code] || 0;
  const priorDebt = Math.max(0, totalLifetimeDebt - unpaid);
  const grandTotalUnpaid = priorDebt + unpaid;

  const shouldImposeTax = customerRow.customer_should_impose_tax;
  const finalTax = shouldImposeTax ? totalTax : 0;
  const finalGrandTotal = shouldImposeTax
    ? totalSalesNet + finalTax
    : totalSalesNet;

  return (
    <div className="hidden print:block w-full bg-white text-black font-serif">
      <style>{`
          @media print {
            .page-break { page-break-before: always; }
            @page { size: A4 portrait; margin: 0; }
          }
        `}</style>

      <div className="text-right text-xs mb-1 font-serif">第 1 頁</div>
      <div className="text-center mb-4">
        <h1 className="text-2xl font-black tracking-widest">
          基香食品有限公司
        </h1>
        <h2 className="text-xl font-bold tracking-widest mt-1">
          收款對帳單明細表
        </h2>
      </div>

      <div className="flex justify-between text-xs mb-3 border-b-2 border-black pb-2 leading-relaxed">
        <div className="space-y-0.5">
          <div>
            對象編號：{customerRow.customer_code} {customerRow.customer_name}
          </div>
          <div>統一編號：{customerRow.customer_tax_id}</div>
          <div>電 話：{customerRow.customer_phone}</div>
          <div>公司地址：{customerRow.customer_address}</div>
          <div>
            結帳日期：{startDate.replace(/-/g, "/")} 到{" "}
            {endDate.replace(/-/g, "/")}
          </div>
          <div>製表日期：{todayStr}</div>
        </div>
        <div className="space-y-0.5 text-right">
          <div>傳真：(02)8786-9139</div>
        </div>
      </div>

      <table className="w-full text-xs border-collapse border border-black mb-4">
        <thead>
          <tr className="border-b border-black text-center font-bold">
            <th className="border border-black py-1.5 px-2">單據日期</th>
            <th className="border border-black py-1.5 px-2">單據編號</th>
            <th className="border border-black py-1.5 px-2 text-left">
              貨品名稱
            </th>
            <th className="border border-black py-1.5 px-2">規格</th>
            <th className="border border-black py-1.5 px-2 text-right">單價</th>
            <th className="border border-black py-1.5 px-2 text-right">KG</th>
            <th className="border border-black py-1.5 px-2 text-right">小計</th>
            <th className="border border-black py-1.5 px-2 text-right">
              總計金額
            </th>
          </tr>
        </thead>
        <tbody>
          {sortedNotes.map((dn, idx) => {
            const initialItemTotal = getInitialRowAmount(dn);
            const nMonth =
              extractYearMonth(dn.created_at) ||
              extractYearMonth(dn.note_date) ||
              "UNKNOWN";
            const pairedMovements =
              sameMonthMovementsByNoteKey[
                `${nMonth}__${String(dn.note_number || "")}`
              ] || [];

            return (
              <React.Fragment key={dn.id || `${dn.note_number}-${idx}`}>
                <tr className="border-b border-black h-7">
                  <td className="border border-black text-center font-mono">
                    {dn.note_date}
                  </td>
                  <td className="border border-black text-center font-mono">
                    {dn.note_number}
                  </td>
                  <td className="border border-black text-left px-2 font-bold">
                    {dn.product_name}
                  </td>
                  <td className="border border-black text-center">
                    {dn.spec || "-"}
                  </td>
                  <td className="border border-black text-right font-mono px-2">
                    {formatMoney(dn.sales_price || 0)}
                  </td>
                  <td className="border border-black text-right font-mono px-2">
                    {formatMoney(dn.quantity)}
                  </td>
                  <td className="border border-black text-right font-mono px-2">
                    {formatMoney(initialItemTotal)}
                  </td>
                  <td className="border border-black text-right font-mono px-2 font-bold">
                    {formatMoney(initialItemTotal)}
                  </td>
                </tr>

                {pairedMovements.map((mov, mIdx) => {
                  const displayDate = mov.return_date || mov.note_date || "";
                  const tagLabel =
                    mov.return_type === "RETURN"
                      ? "【退貨異動】"
                      : "【銷貨折讓】";
                  return (
                    <tr
                      key={`same-mov-${nMonth}-${mov.note_number || ""}-${mov.id || mIdx}`}
                      className="border-b border-black h-7 bg-red-50/40 text-red-600"
                    >
                      <td className="border border-black text-center font-mono text-red-600">
                        {displayDate}
                      </td>
                      <td className="border border-black text-center font-mono text-red-600">
                        {mov.note_number}
                      </td>
                      <td
                        className="border border-black text-left px-2 text-red-600 font-bold"
                        colSpan="5"
                      >
                        {tagLabel} [{nMonth}]
                        {mov.return_items && mov.return_items.length > 0
                          ? ` 品項: ${formatReturnItemsDisplay(mov.return_items)}`
                          : mov.product_name
                            ? ` 品項: ${mov.product_name}`
                            : ""}
                        {mov.return_detail
                          ? `｜細節: ${mov.return_detail}`
                          : ""}
                      </td>
                      <td className="border border-black text-right font-mono px-2 font-bold text-red-600">
                        {parseFloat(mov.return_amount || 0) > 0
                          ? `-$${formatMoney(mov.return_amount)}`
                          : "-"}
                      </td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}

          {crossMonthMovementGroups.map((grp) =>
            grp.items.map((mov, mIdx) => {
              const displayDate = mov.return_date || mov.note_date || "";
              const tagLabel =
                mov.return_type === "RETURN" ? "【退貨異動】" : "【銷貨折讓】";
              return (
                <tr
                  key={`mov-${grp.groupKey}-${mov.note_number || ""}-${mov.id || mIdx}`}
                  className="border-b border-black h-7 bg-red-50/40 text-red-600"
                >
                  <td className="border border-black text-center font-mono text-red-600">
                    {displayDate}
                  </td>
                  <td className="border border-black text-center font-mono text-red-600">
                    {mov.note_number}
                  </td>
                  <td
                    className="border border-black text-left px-2 text-red-600 font-bold"
                    colSpan="5"
                  >
                    {tagLabel} [{grp.groupKey}]
                    {mov.return_items && mov.return_items.length > 0
                      ? ` 品項: ${formatReturnItemsDisplay(mov.return_items)}`
                      : mov.product_name
                        ? ` 品項: ${mov.product_name}`
                        : ""}
                    {mov.return_detail ? `｜細節: ${mov.return_detail}` : ""}
                  </td>
                  <td className="border border-black text-right font-mono px-2 font-bold text-red-600">
                    {parseFloat(mov.return_amount || 0) > 0
                      ? `-$${formatMoney(mov.return_amount)}`
                      : "-"}
                  </td>
                </tr>
              );
            }),
          )}
        </tbody>
      </table>

      <div className="border-2 border-black p-3 text-xs space-y-1.5 font-bold">
        <div className="grid grid-cols-3 gap-4">
          <div>
            合計金額：
            <span className="font-mono text-sm">
              {formatMoney(totalSalesNet)}
            </span>
          </div>
          <div>
            折讓金額：{" "}
            <span className="font-mono text-sm">
              {formatMoney(totalAllowance)}
            </span>
          </div>
          <div>
            可沖銷金額： <span className="font-mono text-sm">0</span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4 border-t border-black pt-1.5">
          <div>
            營業稅：
            <span className="font-mono text-sm">{formatMoney(finalTax)}</span>
          </div>
          <div>
            已收金額：
            <span className="font-mono text-sm">{formatMoney(totalPaid)}</span>
          </div>
          <div>
            前期欠款：
            <span className="font-mono text-sm">{formatMoney(priorDebt)}</span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4 font-black text-sm border-t-2 border-black pt-1.5">
          <div>
            總計金額：
            <span className="font-mono">{formatMoney(finalGrandTotal)}</span>
          </div>
          <div>
            本期未清金額：
            <span className="font-mono">{formatMoney(unpaid)}</span>
          </div>
          <div>
            總未清金額：
            <span className="font-mono text-base">
              {formatMoney(grandTotalUnpaid)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// 🌟 正式列印：應收帳款統計表全表（單一合併表單，異動一律以 return_date 區分）
// ==========================================
const AllCustomersSummaryPrintTemplate = ({
  arData,
  startDate,
  endDate,
  debtMap,
}) => {
  const todayStr = new Date()
    .toLocaleDateString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
    .replace(/\//g, "/");

  const rowsMap = {};
  (arData || []).forEach((row) => {
    const code = row.customer_code;
    if (!rowsMap[code]) {
      rowsMap[code] = {
        customer_code: code,
        customer_name: row.customer_name,
        customer_should_impose_tax: row.customer_should_impose_tax ?? true,
        total_sales_amount: 0,
        total_tax_amount: 0,
        grand_total: 0,
        allowance_amount: 0,
        total_paid_amount: 0,
        total_unpaid_amount: 0,
      };
    }

    const target = rowsMap[code];
    const notes = row.delivery_notes || [];

    if (notes.length > 0) {
      notes.forEach((dn) => {
        const noteDate = dn.note_date || "";
        const inNoteRange =
          !noteDate || isDateInRange(noteDate, startDate, endDate);
        const hasMovementInPeriod = Boolean(
          dn.return_type &&
          dn.return_date &&
          isDateInRange(dn.return_date, startDate, endDate),
        );

        const origSales = parseFloat(
          dn.original_total_amount ?? dn.grand_total ?? 0,
        );
        const origTax = parseFloat(dn.original_tax_amount ?? 0);
        const origGrand = parseFloat(
          dn.original_grand_total ?? dn.grand_total ?? 0,
        );
        const paidRaw = parseFloat(dn.paid_amount || 0);

        if (inNoteRange) {
          if (hasMovementInPeriod) {
            target.grand_total += parseFloat(dn.grand_total || 0);
            target.total_paid_amount += paidRaw;
            target.total_unpaid_amount += parseFloat(dn.unpaid_amount || 0);
          } else {
            target.total_sales_amount += origSales;
            target.total_tax_amount += origTax;
            target.grand_total += origGrand;
            target.total_paid_amount += paidRaw;
            target.total_unpaid_amount += Math.max(origGrand - paidRaw, 0);
          }
        }

        if (
          dn.return_type === "ALLOWANCE" &&
          dn.return_date &&
          isDateInRange(dn.return_date, startDate, endDate)
        ) {
          target.allowance_amount += parseFloat(dn.return_amount || 0);
        }
      });
    } else {
      target.total_sales_amount += parseFloat(row.total_sales_amount || 0);
      target.total_tax_amount += parseFloat(row.total_tax_amount || 0);
      target.grand_total += parseFloat(row.grand_total || 0);
      target.total_paid_amount += parseFloat(row.total_paid_amount || 0);
      target.total_unpaid_amount += parseFloat(row.total_unpaid_amount || 0);

      (row.movement_groups || []).forEach((grp) => {
        (grp.items || []).forEach((mov) => {
          if (
            mov.return_type === "ALLOWANCE" &&
            mov.return_date &&
            isDateInRange(mov.return_date, startDate, endDate)
          ) {
            target.allowance_amount += parseFloat(mov.return_amount || 0);
          }
        });
      });
    }
  });

  const summaryRows = Object.values(rowsMap).sort((a, b) =>
    String(a.customer_code || "").localeCompare(String(b.customer_code || "")),
  );

  return (
    <div className="hidden print:block w-full bg-white text-black font-serif p-6 mx-auto">
      <style>{`
          @media print {
            .page-break { page-break-before: always; }
            @page { size: A4 portrait; margin: 0; }
          }
        `}</style>

      <div className="text-right text-xs mb-1 font-serif">第 1 頁</div>
      <div className="text-center mb-4">
        <h1 className="text-2xl font-black tracking-widest">
          基香食品有限公司
        </h1>
        <h2 className="text-xl font-bold tracking-widest mt-1">
          應收帳款統計表
        </h2>
      </div>

      <div className="text-xs mb-3 border-b-2 border-black pb-2 space-y-0.5 font-bold">
        <div>
          結帳日期：{startDate.replace(/-/g, "/")} 到{" "}
          {endDate.replace(/-/g, "/")}
        </div>
        <div>製表日期：{todayStr}</div>
      </div>

      <table className="w-full text-xs border-collapse border border-black mb-4 text-center">
        <thead>
          <tr className="border-b border-black font-bold">
            <th className="border border-black py-1.5 px-2">客戶編號</th>
            <th className="border border-black py-1.5 px-2 text-left">
              客戶名稱
            </th>
            <th className="border border-black py-1.5 px-2 text-right">
              營業稅
            </th>
            <th className="border border-black py-1.5 px-2 text-right">
              合計金額
            </th>
            <th className="border border-black py-1.5 px-2 text-right">
              總計金額
            </th>
            <th className="border border-black py-1.5 px-2 text-right">
              折讓金額
            </th>
            <th className="border border-black py-1.5 px-2 text-right">
              已收金額
            </th>
            <th className="border border-black py-1.5 px-2 text-right">
              前期未收款
            </th>
            <th className="border border-black py-1.5 px-2 text-right">
              總未清金額
            </th>
          </tr>
        </thead>
        <tbody>
          {summaryRows.map((row, idx) => {
            const totalLifetimeDebt = debtMap[row.customer_code] || 0;
            const prior = Math.max(
              0,
              totalLifetimeDebt - (row.total_unpaid_amount || 0),
            );

            const shouldImposeTax = row.customer_should_impose_tax ?? true;
            const taxAmt = shouldImposeTax ? row.total_tax_amount || 0 : 0;
            const grandTotalAmt = shouldImposeTax
              ? row.grand_total || 0
              : row.total_sales_amount || 0;

            return (
              <tr key={idx} className="border-b border-black h-7">
                <td className="border border-black font-mono">
                  {row.customer_code}
                </td>
                <td className="border border-black text-left px-2 font-bold">
                  {row.customer_name}
                </td>
                <td className="border border-black text-right font-mono px-2">
                  {formatMoney(taxAmt)}
                </td>
                <td className="border border-black text-right font-mono px-2">
                  {formatMoney(row.total_sales_amount)}
                </td>
                <td className="border border-black text-right font-mono px-2 font-bold">
                  {formatMoney(grandTotalAmt)}
                </td>
                <td className="border border-black text-right font-mono px-2">
                  {formatMoney(row.allowance_amount)}
                </td>
                <td className="border border-black text-right font-mono px-2">
                  {formatMoney(row.total_paid_amount)}
                </td>
                <td className="border border-black text-right font-mono px-2">
                  {formatMoney(prior)}
                </td>
                <td className="border border-black text-right font-mono px-2 font-bold">
                  {formatMoney(prior + (row.total_unpaid_amount || 0))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

// ==========================================
// 🌟 正式列印：應付帳款統計表全表（依月份 YYYY-MM 分組，Highlight 異動/處置批號）
// ==========================================
const AllProvidersApSummaryPrintTemplate = ({
  apData,
  batches,
  providers,
  apMovementsByProvider,
  startDate,
  endDate,
}) => {
  const todayStr = new Date()
    .toLocaleDateString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
    .replace(/\//g, "/");

  const providerMetaMap = useMemo(() => {
    const map = {};
    extractArrayData(providers).forEach((p) => {
      map[String(p.id)] = p;
    });
    return map;
  }, [providers]);

  const monthlyGroups = useMemo(() => {
    const allBatches = extractArrayData(batches);
    const groupsMap = {};

    const ensureMonthBucket = (monthKey) => {
      const mKey = monthKey || "UNKNOWN";
      if (!groupsMap[mKey]) {
        groupsMap[mKey] = {
          monthKey: mKey,
          providersMap: {},
        };
      }
      return groupsMap[mKey];
    };

    const ensureProviderEntry = (monthBucket, row) => {
      const pKey = String(row.provider_id);
      if (!monthBucket.providersMap[pKey]) {
        const meta = providerMetaMap[pKey] || {};
        monthBucket.providersMap[pKey] = {
          provider_id: row.provider_id,
          provider_code: meta.code || row.provider_code || "",
          provider_name: row.provider_name || meta.name || "未知廠商",
          contact_phone: meta.phone || meta.contact_phone || "",
          raw_purchase_total: 0,
          deducted_amount: 0,
          net_payable_total: 0,
          item_count: 0,
          anomaly_batches: [],
          items: [],
        };
      }
      return monthBucket.providersMap[pKey];
    };

    (apData || []).forEach((row) => {
      const pKey = String(row.provider_id);
      const items = Array.isArray(row.items) ? row.items : [];
      const providerMatIds = new Set(
        items
          .map((it) => it.material_id)
          .filter((id) => id !== null && id !== undefined)
          .map((id) => String(id)),
      );

      const localMovs = apMovementsByProvider?.[pKey] || [];
      const localMovByBatchId = {};
      localMovs.forEach((m) => {
        if (m.batch_id !== undefined && m.batch_id !== null) {
          localMovByBatchId[String(m.batch_id)] = m;
        }
      });

      const matchedBatches = allBatches.filter((b) => {
        const matType = String(b.material_type || "").toUpperCase();
        if (matType === "PRODUCTION" || matType === "SEMI") return false;
        const prId = b.source_pr_item_detail?.requisition_id;
        const matchPr =
          prId !== undefined &&
          prId !== null &&
          items.some((it) => String(it.requisition_id) === String(prId));
        const matchMat =
          providerMatIds.size > 0 && providerMatIds.has(String(b.material));
        return matchPr || matchMat || Boolean(localMovByBatchId[String(b.id)]);
      });

      const anomalyList = matchedBatches
        .filter((b) => {
          const localM = localMovByBatchId[String(b.id)];
          const hasRet =
            Boolean(b.return_type) ||
            Boolean(localM?.movement_type) ||
            parseFloat(b.return_amount || 0) > 0 ||
            parseFloat(b.return_qty || 0) > 0;
          const hasDisp =
            (Boolean(b.disposal_type) && b.disposal_type !== "NONE") ||
            (Boolean(localM?.disposal_type) && localM.disposal_type !== "NONE");
          return hasRet || hasDisp;
        })
        .map((b) => {
          const localM = localMovByBatchId[String(b.id)];
          const dispCode =
            b.disposal_type && b.disposal_type !== "NONE"
              ? b.disposal_type
              : localM?.disposal_type;
          const dispLabel =
            dispCode && dispCode !== "NONE"
              ? DISPOSAL_LABEL_MAP[dispCode] ||
                b.disposal_type_display ||
                dispCode
              : "";
          const retType = b.return_type || localM?.movement_type || "";
          const retLabel =
            retType === "RETURN"
              ? "退貨"
              : retType === "ALLOWANCE"
                ? "折讓"
                : "";
          const dedAmt =
            parseFloat(b.return_amount || 0) > 0
              ? parseFloat(b.return_amount || 0)
              : parseFloat(localM?.return_amount || 0);
          return {
            id: b.id,
            batch_number: b.batch_number,
            material_name: b.material_name || "",
            unit: b.unit || "KG",
            remaining_qty: parseFloat(b.remaining_qty || 0),
            retLabel,
            dispLabel,
            dedAmt,
            note: (b.note || localM?.detail || "").trim(),
          };
        });

      const totalDeductedForProvider =
        row.return_amount !== undefined && row.return_amount !== null
          ? parseFloat(row.return_amount || 0)
          : localMovs.reduce(
              (sum, m) => sum + (parseFloat(m.return_amount) || 0),
              0,
            );

      if (items.length === 0) {
        const mKey = extractYearMonth(startDate) || "UNKNOWN";
        const mBucket = ensureMonthBucket(mKey);
        const pEntry = ensureProviderEntry(mBucket, row);
        const rawAmt = parseFloat(row.grand_total || 0);
        pEntry.raw_purchase_total += rawAmt;
        pEntry.deducted_amount += totalDeductedForProvider;
        pEntry.net_payable_total += Math.max(
          rawAmt - totalDeductedForProvider,
          0,
        );
        pEntry.anomaly_batches = anomalyList;
        return;
      }

      const itemsByMonth = {};
      items.forEach((it) => {
        const mKey =
          extractYearMonth(it.request_date) ||
          extractYearMonth(startDate) ||
          "UNKNOWN";
        if (!itemsByMonth[mKey]) itemsByMonth[mKey] = [];
        itemsByMonth[mKey].push(it);
      });

      const monthKeys = Object.keys(itemsByMonth).sort();

      monthKeys.forEach((mKey, mIdx) => {
        const mBucket = ensureMonthBucket(mKey);
        const pEntry = ensureProviderEntry(mBucket, row);
        const mItems = itemsByMonth[mKey];
        const mRawTotal = mItems.reduce(
          (sum, it) => sum + (parseFloat(it.item_total) || 0),
          0,
        );
        const mDeduct = mIdx === 0 ? totalDeductedForProvider : 0;

        pEntry.raw_purchase_total += mRawTotal;
        pEntry.deducted_amount += mDeduct;
        pEntry.net_payable_total += Math.max(mRawTotal - mDeduct, 0);
        pEntry.item_count += mItems.length;
        pEntry.items.push(...mItems);
        if (mIdx === 0) {
          pEntry.anomaly_batches = anomalyList;
        }
      });
    });

    return Object.values(groupsMap)
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .map((grp) => ({
        monthKey: grp.monthKey,
        rows: Object.values(grp.providersMap).sort((a, b) =>
          String(a.provider_code || a.provider_name).localeCompare(
            String(b.provider_code || b.provider_name),
          ),
        ),
      }));
  }, [
    apData,
    batches,
    providers,
    apMovementsByProvider,
    providerMetaMap,
    startDate,
  ]);

  return (
    <div className="hidden print:block w-full bg-white text-black font-serif p-6 mx-auto">
      <style>{`
          @media print {
            .page-break { page-break-before: always; }
            @page { size: A4 portrait; margin: 0; }
          }
        `}</style>

      <div className="text-right text-xs mb-1 font-serif">第 1 頁</div>
      <div className="text-center mb-4">
        <h1 className="text-2xl font-black tracking-widest">
          基香食品有限公司
        </h1>
        <h2 className="text-xl font-bold tracking-widest mt-1">
          應付帳款統計表
        </h2>
      </div>

      <div className="text-xs mb-3 border-b-2 border-black pb-2 space-y-0.5 font-bold">
        <div>
          結帳日期：{startDate.replace(/-/g, "/")} 到{" "}
          {endDate.replace(/-/g, "/")}
        </div>
        <div>製表日期：{todayStr}</div>
      </div>

      {monthlyGroups.length === 0 ? (
        <div className="text-center text-xs py-6 border border-black font-bold">
          此區間無應付帳款統計資料
        </div>
      ) : (
        monthlyGroups.map((grp, gIdx) => {
          const monthRawSum = grp.rows.reduce(
            (s, r) => s + r.raw_purchase_total,
            0,
          );
          const monthDeductSum = grp.rows.reduce(
            (s, r) => s + r.deducted_amount,
            0,
          );
          const monthNetSum = grp.rows.reduce(
            (s, r) => s + r.net_payable_total,
            0,
          );

          return (
            <div
              key={grp.monthKey}
              className={gIdx > 0 ? "page-break mt-6" : "mb-6"}
            >
              <div className="text-xs font-black mb-1.5 flex justify-between items-center">
                <span>歸屬月份：{grp.monthKey}</span>
                <span>共 {grp.rows.length} 家供應商</span>
              </div>

              <table className="w-full text-xs border-collapse border border-black mb-3 text-center">
                <thead>
                  <tr className="border-b border-black font-bold">
                    <th className="border border-black py-1.5 px-2">
                      廠商編號
                    </th>
                    <th className="border border-black py-1.5 px-2 text-left">
                      供應商名稱
                    </th>
                    <th className="border border-black py-1.5 px-2 text-right">
                      入庫筆數
                    </th>
                    <th className="border border-black py-1.5 px-2 text-right">
                      入庫原應付
                    </th>
                    <th className="border border-black py-1.5 px-2 text-right">
                      退折讓扣減
                    </th>
                    <th className="border border-black py-1.5 px-2 text-right">
                      應付淨額
                    </th>
                    <th className="border border-black py-1.5 px-2 text-left">
                      異動／處置批號
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {grp.rows.map((row) => {
                    const hasAnomaly = row.anomaly_batches.length > 0;
                    return (
                      <tr
                        key={`${grp.monthKey}-${row.provider_id}`}
                        className={`border-b border-black h-7`}
                      >
                        <td className="border border-black font-mono px-1.5">
                          {row.provider_code || row.provider_id}
                        </td>
                        <td className="border border-black text-left px-2 font-bold">
                          {row.provider_name}
                          {hasAnomaly && " 【異動/處置】"}
                        </td>
                        <td className="border border-black text-right font-mono px-2">
                          {row.item_count}
                        </td>
                        <td className="border border-black text-right font-mono px-2">
                          {formatMoney(row.raw_purchase_total)}
                        </td>
                        <td className="border border-black text-right font-mono px-2">
                          {row.deducted_amount > 0
                            ? `-${formatMoney(row.deducted_amount)}`
                            : "0"}
                        </td>
                        <td className="border border-black text-right font-mono px-2 font-bold">
                          {formatMoney(row.net_payable_total)}
                        </td>
                        <td className="border border-black text-left px-2">
                          {hasAnomaly
                            ? row.anomaly_batches
                                .map((ab) => {
                                  const tags = [ab.retLabel, ab.dispLabel]
                                    .filter(Boolean)
                                    .join("/");
                                  const amtPart =
                                    ab.dedAmt > 0
                                      ? ` -$${formatMoney(ab.dedAmt)}`
                                      : "";
                                  const remPart = ` (剩餘 ${formatMoney(ab.remaining_qty)} ${ab.unit})`;
                                  return `${ab.batch_number}${tags ? `[${tags}]` : ""}${amtPart}${remPart}`;
                                })
                                .join("；")
                            : row.contact_phone || "-"}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 border-black font-black h-7 bg-gray-50">
                    <td
                      className="border border-black text-right px-2"
                      colSpan="3"
                    >
                      {grp.monthKey} 小計
                    </td>
                    <td className="border border-black text-right font-mono px-2">
                      {formatMoney(monthRawSum)}
                    </td>
                    <td className="border border-black text-right font-mono px-2">
                      {monthDeductSum > 0
                        ? `-${formatMoney(monthDeductSum)}`
                        : "0"}
                    </td>
                    <td className="border border-black text-right font-mono px-2">
                      {formatMoney(monthNetSum)}
                    </td>
                    <td className="border border-black px-2" />
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })
      )}
    </div>
  );
};

// ==========================================
// Main Page Component
// ==========================================
export default function AccountingPage() {
  const [activeTab, setActiveTab] = useState("REPORTS");
  const [reportSubTab, setReportSubTab] = useState("AR");
  const [paymentSubTab, setPaymentSubTab] = useState("ALL");
  const [isLoading, setIsLoading] = useState(false);

  const [startDate, setStartDate] = useState(getFirstDayOfPrevMonth());
  const [endDate, setEndDate] = useState(getFifthDayOfCurrentMonth());

  const [arCustomerCode, setArCustomerCode] = useState("");
  const [arStatusFilter, setArStatusFilter] = useState("");
  const [expandedArCustomers, setExpandedArCustomers] = useState(new Set());
  const [expandedApProviders, setExpandedApProviders] = useState(new Set());
  const [apMovementsByProvider, setApMovementsByProvider] = useState({});

  const [returnsStatusFilter, setReturnsStatusFilter] = useState("");

  const [printCustomerData, setPrintCustomerData] = useState(null);
  const [isPrintAllSummary, setIsPrintAllSummary] = useState(false);
  const [isPrintApSummary, setIsPrintApSummary] = useState(false);
  const [checkClearDates, setCheckClearDates] = useState({});

  const initialApMovementModal = {
    isOpen: false,
    providerId: "",
    providerName: "",
    items: [],
    selectedBatchId: "",
    movementType: "RETURN",
    disposalType: "NONE_ACTION",
    returnQty: "",
    returnAmount: "",
    detail: "",
    isSubmitting: false,
  };

  const [apMovementModal, setApMovementModal] = useState(
    initialApMovementModal,
  );
  const [batches, setBatches] = useState([]);

  const initialGoodsMovementModal = {
    isOpen: false,
    deliveryNoteId: null,
    noteNumber: "",
    productionOrderNumber: "",
    spec: "",
    unit: "KG",
    salesUnit: "",
    salesPackUnit: "",
    availableItems: [],
    selectedItemIds: [],
    returnType: "RETURN",
    returnAmount: "",
    returnDetail: "",
    returnDate: new Date().toISOString().split("T")[0],
  };
  const [goodsMovementModal, setGoodsMovementModal] = useState(
    initialGoodsMovementModal,
  );

  const [allDeliveryNotes, setAllDeliveryNotes] = useState([]);

  const filteredDeliveryNotes = useMemo(() => {
    const list = extractArrayData(allDeliveryNotes);
    return list.filter((dn) => {
      if (
        dn.note_date &&
        !(dn.note_date >= startDate && dn.note_date <= endDate)
      ) {
        return false;
      }
      if (
        arCustomerCode &&
        String(dn.customer_info?.code || "") !== String(arCustomerCode)
      ) {
        return false;
      }
      const hasMovement = Boolean(dn.return_type);
      const isSettled = Boolean(dn.is_fully_paid);
      if (returnsStatusFilter === "SETTLED_NO_MOVEMENT") {
        return isSettled && !hasMovement;
      }
      if (returnsStatusFilter === "UNSETTLED_NO_MOVEMENT") {
        return !isSettled && !hasMovement;
      }
      if (returnsStatusFilter === "HAS_MOVEMENT") {
        return hasMovement;
      }
      return true;
    });
  }, [
    allDeliveryNotes,
    startDate,
    endDate,
    arCustomerCode,
    returnsStatusFilter,
  ]);

  const [arData, setArData] = useState([]);
  const [apData, setApData] = useState([]);
  const [debtData, setDebtData] = useState([]);
  const [miscRecords, setMiscRecords] = useState([]);
  const [payments, setPayments] = useState([]);
  const [pendingChecks, setPendingChecks] = useState([]);

  const filteredDebtData = useMemo(() => {
    const list = extractArrayData(debtData);
    if (!arCustomerCode) return list;
    return list.filter(
      (row) => String(row.customer_code || "") === String(arCustomerCode),
    );
  }, [debtData, arCustomerCode]);

  const [customers, setCustomers] = useState([]);
  const [providers, setProviders] = useState([]);

  const [unpaidNotesList, setUnpaidNotesList] = useState([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState([]);

  const [isMiscModalOpen, setIsMiscModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [editingMisc, setEditingMisc] = useState(null);

  const [expandedPaymentRows, setExpandedPaymentRows] = useState(new Set());

  const [apBatchUsageMap, setApBatchUsageMap] = useState({});
  const [isLoadingApBatchUsage, setIsLoadingApBatchUsage] = useState(false);

  const selectedApBatch = useMemo(() => {
    const list = extractArrayData(batches);
    return (
      list.find(
        (b) => String(b.id) === String(apMovementModal.selectedBatchId),
      ) || null
    );
  }, [batches, apMovementModal.selectedBatchId]);

  const selectedApBatchUsage = useMemo(() => {
    if (!selectedApBatch) {
      return {
        has_active_usage: false,
        affected_mrps: [],
        affected_production_orders: [],
      };
    }
    const bNum = String(selectedApBatch.batch_number || "").trim();
    return (
      apBatchUsageMap[`id_${selectedApBatch.id}`] ||
      apBatchUsageMap[`num_${bNum}`] || {
        has_active_usage: false,
        affected_mrps: [],
        affected_production_orders: [],
      }
    );
  }, [selectedApBatch, apBatchUsageMap]);

  const isSelectedApBatchBlocked = Boolean(
    selectedApBatch &&
    (selectedApBatchUsage.has_active_usage ||
      selectedApBatchUsage.affected_mrps.length > 0 ||
      selectedApBatchUsage.affected_production_orders.length > 0),
  );

  useEffect(() => {
    if (!apMovementModal.isOpen || !selectedApBatch) return;
    const bNum = String(selectedApBatch.batch_number || "").trim();
    const bId = selectedApBatch.id;
    const idKey = bId ? `id_${bId}` : null;
    const numKey = bNum ? `num_${bNum}` : null;

    if (
      (idKey && apBatchUsageMap[idKey]) ||
      (numKey && apBatchUsageMap[numKey])
    ) {
      return;
    }

    const fetchUsage = async () => {
      setIsLoadingApBatchUsage(true);
      try {
        const params = new URLSearchParams();
        if (bNum) params.append("batch_number", bNum);
        if (bId) params.append("batch_id", String(bId));

        const res = await fetchWithAuth(
          `/api/batches/active_usage?${params.toString()}`,
        );
        if (res.ok) {
          const json = await res.json();
          const payload = json.data || json || {};
          const info = {
            has_active_usage: Boolean(payload.has_active_usage),
            affected_mrps: Array.isArray(payload.affected_mrps)
              ? payload.affected_mrps
              : [],
            affected_production_orders: Array.isArray(
              payload.affected_production_orders,
            )
              ? payload.affected_production_orders
              : [],
          };
          setApBatchUsageMap((prev) => {
            const next = { ...prev };
            if (idKey) next[idKey] = info;
            if (numKey) next[numKey] = info;
            return next;
          });
        }
      } catch (err) {
        console.error("無法查詢批號使用狀況", err);
      } finally {
        setIsLoadingApBatchUsage(false);
      }
    };

    fetchUsage();
  }, [apMovementModal.isOpen, selectedApBatch, apBatchUsageMap]);

  const togglePaymentRow = (id) => {
    const next = new Set(expandedPaymentRows);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpandedPaymentRows(next);
  };

  const toggleArCustomerRow = (code) => {
    const next = new Set(expandedArCustomers);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    setExpandedArCustomers(next);
  };

  const toggleApProviderRow = (providerId) => {
    const key = String(providerId);
    const next = new Set(expandedApProviders);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpandedApProviders(next);
  };

  const initialMiscForm = {
    transaction_date: new Date().toISOString().split("T")[0],
    transaction_type: "EXPENSE",
    sub_category: "OTHER",
    amount: "",
    category: "",
    note: "",
    is_active: true,
  };
  const [miscForm, setMiscForm] = useState(initialMiscForm);

  const initialPaymentGlobal = {
    payment_date: new Date().toISOString().split("T")[0],
    partner_type: "CUSTOMER",
    customer_id: "",
    provider_id: "",
    reference_notes: "",
  };
  const initialCheckData = {
    amount: "",
    check_number: "",
    due_date: "",
    received_date: new Date().toISOString().split("T")[0],
    cleared_date: "",
    issuer_bank: "",
    note: "",
  };

  const [paymentGlobal, setPaymentGlobal] = useState(initialPaymentGlobal);
  const [transferAmount, setTransferAmount] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [checkData, setCheckData] = useState(initialCheckData);

  const [dialog, setDialog] = useState({
    isOpen: false,
    type: "alert",
    status: "info",
    title: "",
    message: "",
    onConfirm: null,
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

  const fetchBatches = async (providerId = "") => {
    try {
      const targetProviderId = providerId || apMovementModal.providerId;
      const url = targetProviderId
        ? `/api/batches?material_provider=${encodeURIComponent(targetProviderId)}`
        : "/api/batches";
      const res = await fetchWithAuth(url);
      if (res.ok) {
        const list = extractArrayData(await res.json());
        setBatches(list);
        return list;
      }
    } catch (e) {
      console.error("無法載入批號庫存", e);
    }
    return [];
  };

  const fetchBaseData = async () => {
    try {
      const [cusRes, provRes] = await Promise.all([
        fetchWithAuth("/api/vendors"),
        fetchWithAuth("/api/material_providers"),
      ]);
      if (cusRes.ok) setCustomers(extractArrayData(await cusRes.json()));
      if (provRes.ok) setProviders(extractArrayData(await provRes.json()));
    } catch (e) {
      console.error(e);
    }
  };

  const fetchReports = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        start_date: startDate,
        end_date: endDate,
      });

      if (reportSubTab === "AR") {
        if (arCustomerCode) params.append("customer_code", arCustomerCode);
        if (arStatusFilter) params.append("payment_status", arStatusFilter);

        const [arRes, debtRes] = await Promise.all([
          fetchWithAuth(
            `/api/accounting_report/ar_report?${params.toString()}`,
          ),
          fetchWithAuth(`/api/accounting_report/accumulated_debt`),
        ]);

        if (arRes.ok) {
          const data = extractArrayData(await arRes.json());
          setArData(data);
          if (arCustomerCode || data.length === 1) {
            setExpandedArCustomers(new Set(data.map((d) => d.customer_code)));
          }
        }
        if (debtRes.ok) {
          setDebtData(extractArrayData(await debtRes.json()));
        }
      } else if (reportSubTab === "AP") {
        const [apRes, batchRes] = await Promise.all([
          fetchWithAuth(
            `/api/accounting_report/ap_report?${params.toString()}`,
          ),
          fetchWithAuth(`/api/batches`),
        ]);
        if (apRes.ok) setApData(extractArrayData(await apRes.json()));
        if (batchRes.ok) setBatches(extractArrayData(await batchRes.json()));
      } else if (reportSubTab === "DEBT") {
        const res = await fetchWithAuth(
          `/api/accounting_report/accumulated_debt`,
        );
        if (res.ok) setDebtData(extractArrayData(await res.json()));
      } else if (reportSubTab === "RETURNS") {
        const res = await fetchWithAuth(`/api/delivery_notes`);
        if (res.ok) {
          setAllDeliveryNotes(extractArrayData(await res.json()));
        }
      }
    } catch (e) {
      showAlert("錯誤", "報表載入失敗", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchMisc = async () => {
    setIsLoading(true);
    try {
      const res = await fetchWithAuth(
        `/api/misc_trans_record?start_date=${startDate}&end_date=${endDate}`,
      );
      if (res.ok) {
        const data = await res.json();
        setMiscRecords(extractArrayData(data));
      }
    } catch (e) {
      showAlert("錯誤", "雜支紀錄載入失敗", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPayments = async () => {
    setIsLoading(true);
    try {
      if (paymentSubTab === "ALL") {
        const res = await fetchWithAuth(`/api/payment_record`);
        if (res.ok) setPayments(extractArrayData(await res.json()));
      } else {
        const res = await fetchWithAuth(`/api/payment_record/pending_checks`);
        if (res.ok) setPendingChecks(extractArrayData(await res.json()));
      }
    } catch (e) {
      showAlert("錯誤", "金流紀錄載入失敗", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const customerDebtMap = useMemo(() => {
    const map = {};
    debtData.forEach((d) => {
      map[d.customer_code] = d.accumulated_debt || 0;
    });
    return map;
  }, [debtData]);

  useEffect(() => {
    const fetchUnpaidNotes = async () => {
      setSelectedNoteIds([]);
      setUnpaidNotesList([]);

      if (
        paymentGlobal.partner_type === "CUSTOMER" &&
        paymentGlobal.customer_id
      ) {
        const targetCustomer = customers.find(
          (c) => String(c.id) === String(paymentGlobal.customer_id),
        );
        if (targetCustomer) {
          try {
            const res = await fetchWithAuth(
              `/api/delivery_notes?customer_code=${targetCustomer.code}&unpaid_only=true`,
            );
            if (res.ok) {
              const data = await res.json();
              const normalized = extractArrayData(data).map((d) => ({
                id: d.id,
                display_number: d.note_number,
                display_date: d.note_date,
                paid_amount: parseFloat(d.paid_amount || 0),
                unpaid_amount: parseFloat(
                  d.unpaid_amount ?? d.grand_total ?? 0,
                ),
                grand_total: parseFloat(d.grand_total || 0),
                type: "DELIVERY_NOTE",
                is_error: d.return_type !== null,
              }));
              setUnpaidNotesList(normalized);
            }
          } catch (e) {
            console.error("無法取得客戶銷貨單", e);
          }
        }
      } else if (
        paymentGlobal.partner_type === "VENDOR" &&
        paymentGlobal.provider_id
      ) {
        try {
          const res = await fetchWithAuth(
            `/api/purchase_requisitions?unpaid_only=true`,
          );
          if (res.ok) {
            const data = await res.json();
            const filtered = extractArrayData(data).filter(
              (pr) =>
                pr.items &&
                pr.items.some(
                  (i) =>
                    String(i.material_provider_id) ===
                    String(paymentGlobal.provider_id),
                ),
            );
            const normalized = filtered.map((d) => ({
              id: d.id,
              display_number: `PR#${d.id}`,
              display_date: d.request_date,
              paid_amount: parseFloat(d.paid_amount || 0),
              unpaid_amount: parseFloat(d.unpaid_amount ?? d.grand_total ?? 0),
              grand_total: parseFloat(d.grand_total || 0),
              type: "PURCHASE_REQUISITION",
            }));
            setUnpaidNotesList(normalized);
          }
        } catch (e) {
          console.error("無法取得廠商進貨單", e);
        }
      }
    };
    fetchUnpaidNotes();
  }, [
    paymentGlobal.partner_type,
    paymentGlobal.customer_id,
    paymentGlobal.provider_id,
    customers,
  ]);

  useEffect(() => {
    fetchBaseData();
  }, []);

  const availableApBatches = useMemo(() => {
    const list = extractArrayData(batches);
    const providerMatIds = new Set(
      (apMovementModal.items || [])
        .map((it) => it.material_id)
        .filter((id) => id !== null && id !== undefined)
        .map((id) => String(id)),
    );
    return list.filter((b) => {
      const matType = String(b.material_type || "").toUpperCase();
      if (matType === "PRODUCTION" || matType === "SEMI") return false;
      if (providerMatIds.size > 0) {
        return providerMatIds.has(String(b.material));
      }
      return true;
    });
  }, [batches, apMovementModal.items]);

  const getBatchDefaultDisposalValue = (batch) => {
    if (!batch || !batch.disposal_type || batch.disposal_type === "NONE") {
      return "NONE_ACTION";
    }
    return batch.disposal_type;
  };

  const getBatchPrefillValues = (batch, providerId = "") => {
    if (!batch) {
      return {
        movementType: "RETURN",
        disposalType: "NONE_ACTION",
        returnQty: "",
        returnAmount: "",
        detail: "",
      };
    }

    const provKey = String(providerId || apMovementModal.providerId || "");
    const localSaved = (apMovementsByProvider[provKey] || []).find(
      (m) => String(m.batch_id) === String(batch.id),
    );

    const movementType =
      batch.return_type === "ALLOWANCE" ||
      localSaved?.movement_type === "ALLOWANCE"
        ? "ALLOWANCE"
        : localSaved?.movement_type ||
          (batch.return_type === "RETURN" ? "RETURN" : "RETURN");

    const disposalType =
      batch.disposal_type && batch.disposal_type !== "NONE"
        ? batch.disposal_type
        : localSaved?.disposal_type && localSaved.disposal_type !== "NONE"
          ? localSaved.disposal_type
          : getBatchDefaultDisposalValue(batch);

    let resolvedQty = "";
    if (
      batch.return_qty !== undefined &&
      batch.return_qty !== null &&
      parseFloat(batch.return_qty) > 0
    ) {
      resolvedQty = String(parseFloat(batch.return_qty));
    } else if (
      localSaved &&
      localSaved.return_qty !== undefined &&
      localSaved.return_qty !== null &&
      parseFloat(localSaved.return_qty) > 0
    ) {
      resolvedQty = String(parseFloat(localSaved.return_qty));
    }

    let resolvedAmt = "";
    if (
      batch.return_amount !== undefined &&
      batch.return_amount !== null &&
      parseFloat(batch.return_amount) > 0
    ) {
      resolvedAmt = String(parseFloat(batch.return_amount));
    } else if (
      localSaved &&
      localSaved.return_amount !== undefined &&
      localSaved.return_amount !== null &&
      parseFloat(localSaved.return_amount) > 0
    ) {
      resolvedAmt = String(parseFloat(localSaved.return_amount));
    }

    const resolvedDetail =
      (localSaved && localSaved.detail) ||
      batch.return_detail ||
      batch.detail ||
      "";

    return {
      movementType,
      disposalType,
      returnQty: resolvedQty,
      returnAmount: resolvedAmt,
      detail: resolvedDetail,
    };
  };

  const handleOpenApMovementModal = async (apRow) => {
    setApMovementModal({
      ...initialApMovementModal,
      isOpen: true,
      providerId: apRow.provider_id,
      providerName: apRow.provider_name || "",
      items: Array.isArray(apRow.items) ? apRow.items : [],
      selectedBatchId: "",
    });

    await fetchBatches(apRow.provider_id);
  };

  useEffect(() => {
    if (!apMovementModal.isOpen) return;
    if (availableApBatches.length > 0 && !apMovementModal.selectedBatchId) {
      const firstBatch = availableApBatches[0];
      const prefill = getBatchPrefillValues(
        firstBatch,
        apMovementModal.providerId,
      );
      setApMovementModal((prev) => ({
        ...prev,
        selectedBatchId: String(firstBatch.id),
        ...prefill,
      }));
    }
  }, [
    availableApBatches,
    apMovementModal.isOpen,
    apMovementModal.selectedBatchId,
    apMovementModal.providerId,
  ]);

  const handleSaveApMovement = async (e) => {
    e.preventDefault();
    const {
      providerId,
      selectedBatchId,
      movementType,
      disposalType,
      returnQty,
      returnAmount,
      detail,
    } = apMovementModal;

    if (!selectedBatchId) {
      setApMovementModal(initialApMovementModal);
      showAlert("提示", "請選擇要扣庫的批號", "warning");
      return;
    }

    if (isLoadingApBatchUsage) {
      setApMovementModal(initialApMovementModal);
      showAlert("提示", "正在確認批號單據使用狀態，請稍候", "info");
      return;
    }

    if (isSelectedApBatchBlocked) {
      setApMovementModal(initialApMovementModal);
      showAlert(
        "無法操作",
        "此批號目前仍有使用中的單據，禁止執行退貨、折讓或處置操作，請先於對應單據替換批號。",
        "warning",
      );
      return;
    }

    const parsedQty =
      returnQty !== "" && returnQty !== null ? parseFloat(returnQty) : 0;
    const parsedAmt =
      returnAmount !== "" && returnAmount !== null
        ? parseFloat(returnAmount)
        : 0;

    if (Number.isNaN(parsedQty) || parsedQty < 0) {
      setApMovementModal(initialApMovementModal);
      showAlert("提示", "請輸入有效的貨量（不可小於 0）", "warning");
      return;
    }
    if (movementType === "RETURN" && parsedQty < 0) {
      setApMovementModal(initialApMovementModal);
      showAlert("提示", "退貨異動必須輸入有效的退回貨量", "warning");
      return;
    }
    if (Number.isNaN(parsedAmt) || parsedAmt < 0) {
      setApMovementModal(initialApMovementModal);
      showAlert("提示", "請輸入有效的金額（不可小於 0）", "warning");
      return;
    }

    const batchSnapshot = selectedApBatch;
    setApMovementModal((prev) => ({ ...prev, isSubmitting: true }));

    try {
      const effectiveDisposal =
        disposalType && disposalType !== "NONE_ACTION" ? disposalType : null;
      const res = await fetchWithAuth("/api/accounting_report/ap_movement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batch_id: parseInt(selectedBatchId, 10),
          movement_type: movementType,
          disposal_type: effectiveDisposal,
          return_qty: parsedQty,
          return_amount: parsedAmt,
          detail: detail.trim(),
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          errJson.error || errJson.message || "應付貨款異動處理失敗",
        );
      }
      const resJson = await res.json().catch(() => ({}));
      const provKey = String(providerId);
      const movementRecord = {
        id: `${Date.now()}_${selectedBatchId}`,
        batch_id: parseInt(selectedBatchId, 10),
        batch_number: resJson.batch_number || batchSnapshot?.batch_number || "",
        material_id: batchSnapshot?.material || "",
        material_name: batchSnapshot?.material_name || "",
        unit: batchSnapshot?.unit || "KG",
        movement_type: movementType,
        disposal_type:
          resJson.disposal_type ||
          (effectiveDisposal && effectiveDisposal !== "NONE_ACTION"
            ? effectiveDisposal
            : batchSnapshot?.disposal_type || "NONE"),
        return_qty:
          resJson.return_qty !== undefined ? resJson.return_qty : parsedQty,
        return_amount:
          resJson.return_amount !== undefined
            ? resJson.return_amount
            : parsedAmt,
        movement_date:
          resJson.movement_date || new Date().toISOString().split("T")[0],
        detail: detail.trim(),
      };

      setApMovementsByProvider((prev) => {
        const existingList = prev[provKey] || [];
        const filteredOthers = existingList.filter(
          (m) => String(m.batch_id) !== String(selectedBatchId),
        );
        return {
          ...prev,
          [provKey]: [movementRecord, ...filteredOthers],
        };
      });
      setExpandedApProviders((prev) => {
        const next = new Set(prev);
        next.add(provKey);
        return next;
      });

      setApMovementModal(initialApMovementModal);
      showAlert("成功", "已完成應付異動並更新批號庫存", "success");
      await Promise.all([fetchReports(), fetchBatches(provKey)]);
    } catch (err) {
      setApMovementModal(initialApMovementModal);
      showAlert("錯誤", err.message, "error");
    }
  };

  useEffect(() => {
    if (activeTab === "REPORTS") fetchReports();
    else if (activeTab === "MISC") fetchMisc();
    else if (activeTab === "PAYMENTS") fetchPayments();
  }, [
    activeTab,
    reportSubTab,
    paymentSubTab,
    startDate,
    endDate,
    arCustomerCode,
    arStatusFilter,
  ]);

  const handleOpenGoodsMovementModal = (dn) => {
    const productProfile = dn.production_order_detail?.product_profile;
    const baseSpec = dn.spec || productProfile?.spec || "";
    const availableItems = [
      {
        id: `dn_${dn.id}`,
        product_id: productProfile?.id ?? null,
        product_code: productProfile?.code || "",
        product_name: productProfile?.name || "銷貨單主品項",
        spec: baseSpec,
        quantity: dn.quantity,
        unit: dn.unit || productProfile?.unit || "KG",
      },
    ];

    const savedItems = Array.isArray(dn.return_items) ? dn.return_items : [];
    const preselectedIds =
      savedItems.length > 0
        ? availableItems
            .filter((avail) =>
              savedItems.some(
                (s) =>
                  String(s.id) === String(avail.id) ||
                  (s.product_name && s.product_name === avail.product_name),
              ),
            )
            .map((a) => a.id)
        : availableItems.map((a) => a.id);

    const existingRetAmt = parseFloat(dn.return_amount || 0);

    setGoodsMovementModal({
      isOpen: true,
      deliveryNoteId: dn.id,
      noteNumber: dn.note_number,
      productionOrderNumber: dn.production_order_detail?.order_number || "-",
      spec: baseSpec,
      unit: dn.unit || productProfile?.unit,
      salesUnit: productProfile?.sales_unit || "箱",
      salesPackUnit:
        productProfile?.sales_pack_unit &&
        productProfile.sales_pack_unit !== "-"
          ? productProfile.sales_pack_unit
          : "",
      availableItems,
      selectedItemIds:
        preselectedIds.length > 0
          ? preselectedIds
          : availableItems.map((a) => a.id),
      returnType: dn.return_type || "RETURN",
      returnAmount: existingRetAmt > 0 ? String(existingRetAmt) : "",
      returnDetail: dn.return_detail || "",
      returnDate: dn.return_date || new Date().toISOString().split("T")[0],
    });
  };

  const handleSaveGoodsMovement = async (e) => {
    e.preventDefault();
    const {
      deliveryNoteId,
      availableItems,
      selectedItemIds,
      returnType,
      returnAmount,
      returnDetail,
      returnDate,
    } = goodsMovementModal;

    if (!deliveryNoteId) return;

    if (selectedItemIds.length === 0) {
      setGoodsMovementModal(initialGoodsMovementModal);
      showAlert("提示", "請至少勾選一項異動品項", "warning");
      return;
    }

    if (!returnDetail.trim()) {
      setGoodsMovementModal(initialGoodsMovementModal);
      showAlert(
        "提示",
        "請填寫異動細節（例如：退回 1 箱、3 包破損或報廢狀況）",
        "warning",
      );
      return;
    }

    const parsedAmount =
      returnAmount !== "" && returnAmount !== null
        ? parseFloat(returnAmount)
        : 0;

    if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
      setGoodsMovementModal(initialGoodsMovementModal);
      showAlert("提示", "請輸入有效的金額（不可小於 0）", "warning");
      return;
    }

    const chosenItems = availableItems.filter((it) =>
      selectedItemIds.includes(it.id),
    );

    setGoodsMovementModal(initialGoodsMovementModal);

    try {
      const res = await fetchWithAuth(
        `/api/delivery_notes/${deliveryNoteId}/goods_movement`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            return_type: returnType,
            return_amount: parsedAmount,
            return_qty: 0,
            return_items: chosenItems,
            return_detail: returnDetail.trim(),
            return_date: returnDate || new Date().toISOString().split("T")[0],
          }),
        },
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          errJson.data?.error || errJson.error || "貨品異動更新失敗",
        );
      }
      showAlert("成功", "貨品異動紀錄已成功更新", "success");
      fetchReports();
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    }
  };

  const poolSummary = useMemo(() => {
    const tAmt = parseFloat(transferAmount) || 0;
    const cAmt = parseFloat(cashAmount) || 0;
    const chkAmt = parseFloat(checkData.amount) || 0;
    const totalPool = tAmt + cAmt + chkAmt;

    let remainingPool = totalPool;
    const allocationsMap = {};

    selectedNoteIds.forEach((noteId, idx) => {
      const note = unpaidNotesList.find((n) => n.id === noteId);
      if (!note) return;

      const alloc =
        remainingPool > 0 ? Math.min(remainingPool, note.unpaid_amount) : 0;
      remainingPool = Math.max(remainingPool - alloc, 0);
      const remainUnpaid = Math.max(note.unpaid_amount - alloc, 0);

      allocationsMap[noteId] = {
        orderIndex: idx + 1,
        allocated: alloc,
        remainUnpaid,
        isFullyCovered: alloc > 0 && remainUnpaid <= 0,
        isPartiallyCovered: alloc > 0 && remainUnpaid > 0,
      };
    });

    const totalAllocated = totalPool - remainingPool;
    return {
      tAmt,
      cAmt,
      chkAmt,
      totalPool,
      totalAllocated,
      remainingPool,
      allocationsMap,
    };
  }, [
    transferAmount,
    cashAmount,
    checkData.amount,
    selectedNoteIds,
    unpaidNotesList,
  ]);

  const handleToggleSelectNote = (noteId) => {
    setSelectedNoteIds((prev) =>
      prev.includes(noteId)
        ? prev.filter((id) => id !== noteId)
        : [...prev, noteId],
    );
  };

  const handleSaveMisc = async (e) => {
    e.preventDefault();
    const payload = { ...miscForm };
    const url = editingMisc
      ? `/api/misc_trans_record/${editingMisc.id}`
      : "/api/misc_trans_record";
    const method = editingMisc ? "PUT" : "POST";

    try {
      const res = await fetchWithAuth(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("儲存失敗");
      showAlert("成功", "雜支紀錄已儲存", "success");
      setIsMiscModalOpen(false);
      fetchMisc();
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    }
  };

  const handleDeleteMisc = (id) => {
    showConfirm("刪除確認", "確定要刪除這筆雜支紀錄嗎？", async () => {
      closeDialog();
      try {
        const res = await fetchWithAuth(`/api/misc_trans_record/${id}`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error("刪除失敗");
        showAlert("成功", "已成功刪除", "success");
        fetchMisc();
      } catch (err) {
        showAlert("錯誤", err.message, "error");
      }
    });
  };

  const resetPaymentModal = () => {
    setPaymentGlobal(initialPaymentGlobal);
    setTransferAmount("");
    setCashAmount("");
    setCheckData(initialCheckData);
    setSelectedNoteIds([]);
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
    const { tAmt, cAmt, chkAmt, totalPool, allocationsMap } = poolSummary;

    if (
      paymentGlobal.partner_type === "CUSTOMER" &&
      !paymentGlobal.customer_id
    ) {
      showAlert("提示", "請選擇收款客戶", "warning");
      return;
    }
    if (paymentGlobal.partner_type === "VENDOR" && !paymentGlobal.provider_id) {
      showAlert("提示", "請選擇付款廠商", "warning");
      return;
    }
    if (totalPool <= 0) {
      showAlert(
        "提示",
        "請至少在「現金」、「銀行轉帳」或「支票」輸入大於 0 的金額",
        "warning",
      );
      return;
    }

    if (chkAmt > 0) {
      if (
        !checkData.check_number ||
        !checkData.received_date ||
        !checkData.due_date ||
        !checkData.issuer_bank
      ) {
        showAlert(
          "提示",
          "有輸入支票金額時，請完整填寫「票號」、「收票日」、「到期日」與「開票銀行」",
          "warning",
        );
        return;
      }
    }

    const payload = {
      payment_date: paymentGlobal.payment_date,
      partner_type: paymentGlobal.partner_type,
      customer:
        paymentGlobal.partner_type === "CUSTOMER"
          ? paymentGlobal.customer_id
          : null,
      provider:
        paymentGlobal.partner_type === "VENDOR"
          ? paymentGlobal.provider_id
          : null,
      amount: totalPool,
      reference_notes: paymentGlobal.reference_notes.trim(),
      method_details: [],
      checks: [],
      write_offs: [],
    };

    if (tAmt > 0) {
      payload.method_details.push({
        payment_method: "TRANSFER",
        amount: tAmt,
      });
    }
    if (cAmt > 0) {
      payload.method_details.push({
        payment_method: "CASH",
        amount: cAmt,
      });
    }
    if (chkAmt > 0) {
      payload.checks.push({
        check_number: checkData.check_number.trim(),
        received_date: checkData.received_date,
        due_date: checkData.due_date,
        cleared_date: checkData.cleared_date || null,
        is_cleared: Boolean(checkData.cleared_date),
        amount: chkAmt,
        issuer_bank: checkData.issuer_bank.trim(),
        note: checkData.note.trim(),
      });
    }

    selectedNoteIds.forEach((noteId) => {
      const allocInfo = allocationsMap[noteId];
      if (allocInfo && allocInfo.allocated > 0) {
        const noteData = unpaidNotesList.find((n) => n.id === noteId);
        if (!noteData) return;

        const wo = { allocated_amount: allocInfo.allocated };
        if (noteData.type === "DELIVERY_NOTE") wo.delivery_note = noteId;
        if (noteData.type === "PURCHASE_REQUISITION")
          wo.purchase_requisition = noteId;
        payload.write_offs.push(wo);
      }
    });

    try {
      const res = await fetchWithAuth("/api/payment_record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok)
        throw new Error("儲存金流失敗，請檢查輸入資料與單據狀態是否正確");

      showAlert("成功", "金流紀錄已建立，並完成單據沖銷！", "success");
      setIsPaymentModalOpen(false);
      resetPaymentModal();
      fetchPayments();
      if (activeTab === "REPORTS") fetchReports();
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    }
  };

  const handleClearCheckDirect = async (recordId, checkId, clearedDate) => {
    if (!recordId) return;
    const effectiveClearedDate =
      clearedDate || new Date().toISOString().split("T")[0];

    try {
      const res = await fetchWithAuth(
        `/api/payment_record/${recordId}/clear_check`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            check_id: checkId,
            cleared_date: effectiveClearedDate,
          }),
        },
      );
      if (!res.ok) throw new Error("兌現處理失敗");

      showAlert("成功", "支票已成功標記為兌現", "success");
      fetchPayments();
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    }
  };

  const handleDeletePayment = (id) => {
    showConfirm(
      "作廢確認",
      "確定要作廢這筆金流紀錄嗎？(關聯單據的沖銷金額將自動回滾並恢復欠款)",
      async () => {
        closeDialog();
        try {
          const res = await fetchWithAuth(`/api/payment_record/${id}`, {
            method: "DELETE",
          });
          if (!res.ok) throw new Error("作廢失敗");
          showAlert("成功", "已成功作廢，單據欠款金額已回滾", "success");
          fetchPayments();
        } catch (err) {
          showAlert("錯誤", err.message, "error");
        }
      },
    );
  };

  const TabButton = ({ label, icon: Icon, isActive, onClick }) => (
    <button
      type="button"
      onClick={onClick}
      className={`px-5 md:px-6 py-2.5 rounded-full text-sm font-bold flex items-center gap-2 transition-all whitespace-nowrap ${
        isActive
          ? "bg-white text-slate-900 border border-slate-200/70 shadow-2xs"
          : "text-slate-600 hover:text-slate-900 border border-transparent"
      }`}
    >
      <Icon
        size={17}
        strokeWidth={isActive ? 2.5 : 2}
        className={isActive ? "text-blue-600" : "text-slate-400"}
      />
      <span>{label}</span>
    </button>
  );

  const SubTabButton = ({ label, isActive, onClick }) => (
    <button
      type="button"
      onClick={onClick}
      className={`px-4 md:px-5 py-2 rounded-full text-xs md:text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
        isActive
          ? "bg-slate-900 text-white shadow-2xs"
          : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900"
      }`}
    >
      {label}
    </button>
  );

  const DateFilter = () => (
    <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200/90 rounded-full px-3 py-1 shadow-2xs min-h-[42px]">
      <div className="flex items-center gap-1.5 pl-1">
        <CalendarDays size={15} className="text-slate-400 shrink-0" />
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="bg-transparent outline-none text-xs md:text-sm font-bold text-slate-700"
        />
      </div>
      <span className="text-slate-300 font-bold">-</span>
      <div className="flex items-center gap-1.5">
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="bg-transparent outline-none text-xs md:text-sm font-bold text-slate-700"
        />
      </div>
      <button
        type="button"
        onClick={() => {
          if (activeTab === "REPORTS") fetchReports();
          else if (activeTab === "MISC") fetchMisc();
        }}
        className="px-3.5 py-1.5 bg-slate-100/90 text-slate-700 font-bold text-xs rounded-full hover:bg-slate-200/80 transition-colors"
      >
        查詢
      </button>
    </div>
  );

  const renderReports = () => {
    return (
      <div className="space-y-5">
        {/* 🌟 第一層：4個 SubTabs 獨立一組 */}
        <div className="bg-white/90 backdrop-blur-xl p-3.5 md:p-4 rounded-[24px] border border-slate-200/80 shadow-2xs flex items-center overflow-x-auto custom-scrollbar">
          <div className="flex gap-2 p-1 bg-slate-100/80 rounded-full border border-slate-200/60 w-fit shrink-0">
            <SubTabButton
              label="應收貨款 (客戶銷貨單對帳)"
              isActive={reportSubTab === "AR"}
              onClick={() => setReportSubTab("AR")}
            />
            <SubTabButton
              label="貨品異動管理 (退貨/折讓)"
              isActive={reportSubTab === "RETURNS"}
              onClick={() => setReportSubTab("RETURNS")}
            />
            <SubTabButton
              label="客戶累積欠款總覽"
              isActive={reportSubTab === "DEBT"}
              onClick={() => setReportSubTab("DEBT")}
            />
            <SubTabButton
              label="應付貨款 (廠商對帳)"
              isActive={reportSubTab === "AP"}
              onClick={() => setReportSubTab("AP")}
            />
          </div>
        </div>

        {/* 🌟 第二層：日期區間與對應篩選器 (垂直堆疊在 SubTabs 下方) */}
        <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-2xs p-4 md:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 w-full lg:w-auto">
            {(reportSubTab === "AR" ||
              reportSubTab === "RETURNS" ||
              reportSubTab === "DEBT") && (
              <div className="w-full sm:w-72 shrink-0">
                <CustomSelect
                  searchable
                  searchPlaceholder="搜尋客戶名稱或代號"
                  options={[
                    { label: "所有客戶", value: "", name: "", code: "" },
                    ...customers.map((c) => ({
                      label: `[${c.code}] ${c.name}`,
                      value: c.code,
                      name: c.name,
                      code: c.code,
                    })),
                  ]}
                  value={arCustomerCode}
                  onChange={(val) => setArCustomerCode(val)}
                  placeholder="篩選客戶"
                />
              </div>
            )}
            {reportSubTab === "AR" && (
              <div className="w-full sm:w-44 shrink-0">
                <CustomSelect
                  options={[
                    { label: "全部付款狀態", value: "" },
                    { label: "未付款", value: "UNPAID" },
                    { label: "仍欠款 (部分)", value: "PARTIAL" },
                    { label: "已付款", value: "PAID" },
                  ]}
                  value={arStatusFilter}
                  onChange={(val) => setArStatusFilter(val)}
                  placeholder="付款狀態..."
                />
              </div>
            )}
            {reportSubTab === "RETURNS" && (
              <div className="w-full sm:w-56 shrink-0">
                <CustomSelect
                  options={[
                    { label: "全部單據狀態", value: "" },
                    { label: "已結清且無異動", value: "SETTLED_NO_MOVEMENT" },
                    {
                      label: "未結清且無異動",
                      value: "UNSETTLED_NO_MOVEMENT",
                    },
                    { label: "有退折讓異動", value: "HAS_MOVEMENT" },
                  ]}
                  value={returnsStatusFilter}
                  onChange={(val) => setReturnsStatusFilter(val)}
                  placeholder="單據狀態..."
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 w-full lg:w-auto">
            <DateFilter />
            {reportSubTab === "AR" && (
              <button
                type="button"
                onClick={() => {
                  setIsPrintAllSummary(true);
                  setIsPrintApSummary(false);
                  setTimeout(() => window.print(), 200);
                }}
                className="px-4 h-[42px] bg-slate-900 hover:bg-slate-800 text-white rounded-full text-xs font-bold shadow-2xs transition-all flex items-center gap-1.5 whitespace-nowrap active:scale-95"
              >
                <Printer size={15} /> 應收帳款統計表
              </button>
            )}
            {reportSubTab === "AP" && (
              <button
                type="button"
                onClick={() => {
                  setIsPrintAllSummary(false);
                  setIsPrintApSummary(true);
                  setTimeout(() => window.print(), 200);
                }}
                className="px-4 h-[42px] bg-slate-900 hover:bg-slate-800 text-white rounded-full text-xs font-bold shadow-2xs transition-all flex items-center gap-1.5 whitespace-nowrap active:scale-95"
              >
                <Printer size={15} /> 應付帳款統計表
              </button>
            )}
          </div>
        </div>

        {/* 🌟 根據 SubTab 渲染對應的畫面表格 */}
        {reportSubTab === "RETURNS" ? (
          <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden">
            <div className="px-5 md:px-7 py-4 md:py-5 border-b border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
              <div>
                <h3 className="text-base md:text-lg font-extrabold text-slate-900 tracking-tight">
                  退貨與折讓紀錄
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  檢視區間內銷貨單的異動原因與沖銷狀態
                </p>
              </div>
              <span className="px-3.5 py-1.5 bg-blue-50/90 text-blue-700 rounded-full text-xs font-mono font-bold border border-blue-200/70 self-start sm:self-auto">
                共 {filteredDeliveryNotes.length} 筆單據
              </span>
            </div>

            <div className="p-4 md:p-6 lg:p-7">
              {isLoading ? (
                <div className="py-16 text-center text-slate-400 font-bold text-sm">
                  資料載入中...
                </div>
              ) : filteredDeliveryNotes.length === 0 ? (
                <div className="py-16 text-center text-slate-400 font-bold text-sm">
                  此時間區間無任何銷貨單異動紀錄
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredDeliveryNotes.map((dn) => {
                    const custName = dn.customer_info?.name || "-";
                    const custCode = dn.customer_info?.code || "";
                    const prodName =
                      dn.production_order_detail?.product_profile?.name || "-";
                    const paidAmt = parseFloat(dn.paid_amount || 0);
                    const unpaidAmt =
                      dn.unpaid_amount !== undefined &&
                      dn.unpaid_amount !== null
                        ? parseFloat(dn.unpaid_amount)
                        : Math.max(
                            parseFloat(dn.grand_total || 0) - paidAmt,
                            0,
                          );
                    const hasMovement = Boolean(dn.return_type);
                    const isSettled = Boolean(dn.is_fully_paid);
                    const isWrittenOff =
                      paidAmt > 0 ||
                      isSettled ||
                      dn.payment_status === "PAID" ||
                      dn.payment_status === "PARTIAL";

                    const writeOffLabel = isSettled
                      ? "已全額沖銷"
                      : isWrittenOff
                        ? "已部分沖銷"
                        : "尚未沖銷";

                    const writeOffBadgeClass = isSettled
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                      : isWrittenOff
                        ? "bg-blue-50 text-blue-700 border-blue-200/80"
                        : "bg-slate-100 text-slate-600 border-slate-200/80";

                    const movementBadgeClass = !hasMovement
                      ? "bg-slate-100 text-slate-500 border-slate-200/80"
                      : dn.return_type === "RETURN"
                        ? "bg-amber-50 text-amber-800 border-amber-200/80"
                        : "bg-rose-50 text-rose-700 border-rose-200/80";

                    const movementLabel = !hasMovement
                      ? "無異動"
                      : dn.return_type === "RETURN"
                        ? "退貨異動"
                        : "銷貨折讓";

                    const cardHighlightClass = hasMovement
                      ? "bg-rose-50/45 border-rose-200/85 hover:border-rose-300"
                      : !isSettled
                        ? "bg-amber-50/45 border-amber-200/85 hover:border-amber-300"
                        : "bg-white border-slate-200/85 hover:border-slate-300";

                    return (
                      <div
                        key={dn.id}
                        className={`rounded-3xl border hover:shadow-[0_6px_24px_-10px_rgba(15,23,42,0.08)] transition-all p-5 md:p-6 ${cardHighlightClass}`}
                      >
                        {/* 卡片頂列：單號、日期、狀態徽章、操作按鈕 */}
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-sm md:text-base font-extrabold text-slate-900">
                              {dn.note_number}
                            </span>
                            {dn.note_date && (
                              <span className="text-xs font-mono font-semibold text-slate-400">
                                {dn.note_date}
                              </span>
                            )}
                            <span
                              className={`px-3 py-0.5 rounded-full text-xs font-bold border ${movementBadgeClass}`}
                            >
                              {movementLabel}
                            </span>
                            <span
                              className={`px-3 py-0.5 rounded-full text-xs font-bold border ${writeOffBadgeClass}`}
                            >
                              {writeOffLabel}
                            </span>
                          </div>

                          <div className="flex items-center justify-end shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenGoodsMovementModal(dn)}
                              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-full text-xs font-bold shadow-2xs transition-all inline-flex items-center gap-1.5 active:scale-95"
                            >
                              <RefreshCw size={13} strokeWidth={2.4} />
                              <span>異動設定</span>
                            </button>
                          </div>
                        </div>

                        {/* 卡片內容：三區塊 RWD 網格（PC 3欄 / iPad 2欄） */}
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
                          {/* 區塊 1：客戶與出貨資訊 */}
                          <div className="bg-slate-50/75 rounded-2xl p-4 border border-slate-200/60 space-y-2">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                              客戶與出貨明細
                            </div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {custName}
                              {custCode && (
                                <span className="ml-1.5 font-mono text-xs font-semibold text-slate-400">
                                  [{custCode}]
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold text-slate-600 leading-relaxed">
                              {prodName}
                              {dn.spec && (
                                <span className="text-slate-400 font-normal ml-1">
                                  ({dn.spec})
                                </span>
                              )}
                            </div>
                            <div className="pt-1 text-xs font-mono font-bold text-slate-700">
                              出貨數量：{formatMoney(dn.quantity)}{" "}
                              <span className="text-slate-400 font-sans font-medium">
                                {dn.unit}
                              </span>
                            </div>
                          </div>

                          {/* 區塊 2：異動原因與明細 */}
                          <div className="bg-slate-50/75 rounded-2xl p-4 border border-slate-200/60 space-y-2">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                              異動原因與品項
                            </div>
                            {hasMovement ? (
                              <div className="space-y-1.5 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
                                  <span className="text-slate-400 font-semibold">
                                    異動日期
                                  </span>
                                  <span className="font-mono font-bold text-slate-800">
                                    {dn.return_date || "-"}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
                                  <span className="text-slate-400 font-semibold">
                                    異動金額 / 數量
                                  </span>
                                  <span className="font-mono font-bold text-rose-600">
                                    ${formatMoney(dn.return_amount)} ／{" "}
                                    {formatMoney(dn.return_qty)}{" "}
                                    {dn.unit || "KG"}
                                  </span>
                                </div>
                                <div className="text-slate-700 leading-relaxed">
                                  <span className="text-slate-400 font-semibold mr-1">
                                    異動品項：
                                  </span>
                                  <span className="font-bold text-slate-900">
                                    {formatReturnItemsDisplay(dn.return_items)}
                                  </span>
                                </div>
                                <div className="text-slate-700 leading-relaxed">
                                  <span className="text-slate-400 font-semibold mr-1">
                                    異動原因：
                                  </span>
                                  <span className="font-semibold text-rose-700">
                                    {dn.return_detail || "-"}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="py-4 text-xs font-medium text-slate-400">
                                此單據目前無退貨或折讓異動
                              </div>
                            )}
                          </div>

                          {/* 區塊 3：單據沖銷狀態 */}
                          <div className="bg-slate-50/75 rounded-2xl p-4 border border-slate-200/60 space-y-2 md:col-span-2 lg:col-span-1">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                              單據沖銷狀態
                            </div>
                            <div className="space-y-1.5 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-400 font-semibold">
                                  沖銷進度
                                </span>
                                <span
                                  className={`font-bold ${
                                    isSettled
                                      ? "text-emerald-600"
                                      : isWrittenOff
                                        ? "text-blue-600"
                                        : "text-slate-500"
                                  }`}
                                >
                                  {isWrittenOff
                                    ? `${writeOffLabel}（已沖銷 $${formatMoney(paidAmt)}）`
                                    : "尚未執行沖銷"}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 font-mono">
                                <span className="font-sans text-slate-400 font-semibold">
                                  單據總額
                                </span>
                                <span className="font-bold text-slate-800">
                                  ${formatMoney(dn.grand_total)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 font-mono">
                                <span className="font-sans text-slate-400 font-semibold">
                                  已沖銷金額
                                </span>
                                <span className="font-bold text-emerald-600">
                                  ${formatMoney(paidAmt)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 font-mono pt-1 border-t border-slate-200/70">
                                <span className="font-sans text-slate-600 font-bold">
                                  剩餘未沖銷
                                </span>
                                <span
                                  className={`font-extrabold text-sm ${
                                    unpaidAmt > 0
                                      ? "text-rose-600"
                                      : "text-slate-800"
                                  }`}
                                >
                                  ${formatMoney(unpaidAmt)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : reportSubTab === "AP" ? (
          /* 🌟 應付貨款：效法應收貨款可展開明細與異動批號呈現 */
          <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    <th className="py-4 px-5 w-[28%]">廠商名稱</th>
                    <th className="py-4 px-5 text-right">入庫原應付總額</th>
                    <th className="py-4 px-5 text-right text-rose-600">
                      退貨 / 折讓扣減
                    </th>
                    <th className="py-4 px-5 text-right text-emerald-700">
                      扣減後應付淨額
                    </th>
                    <th className="py-4 px-5 text-center w-[150px]">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan="5"
                        className="p-16 text-center text-slate-400 font-bold"
                      >
                        資料載入中...
                      </td>
                    </tr>
                  ) : apData.length === 0 ? (
                    <tr>
                      <td
                        colSpan="5"
                        className="p-16 text-center text-slate-400 font-bold"
                      >
                        此區間無應付紀錄
                      </td>
                    </tr>
                  ) : (
                    apData.map((row) => {
                      const provKey = String(row.provider_id);
                      const isExpanded = expandedApProviders.has(provKey);
                      const items = Array.isArray(row.items) ? row.items : [];
                      const providerMatIds = new Set(
                        items
                          .map((it) => it.material_id)
                          .filter((id) => id !== null && id !== undefined)
                          .map((id) => String(id)),
                      );

                      const localMovs = apMovementsByProvider[provKey] || [];
                      const localMovByBatchId = {};
                      localMovs.forEach((m) => {
                        if (m.batch_id !== undefined && m.batch_id !== null) {
                          localMovByBatchId[String(m.batch_id)] = m;
                        }
                      });

                      const backendMovBatches = extractArrayData(
                        batches,
                      ).filter((b) => {
                        const matType = String(
                          b.material_type || "",
                        ).toUpperCase();
                        if (matType === "PRODUCTION" || matType === "SEMI")
                          return false;
                        const prId = b.source_pr_item_detail?.requisition_id;
                        const matchPr =
                          prId !== undefined &&
                          prId !== null &&
                          items.some(
                            (it) => String(it.requisition_id) === String(prId),
                          );
                        const matchMat =
                          providerMatIds.size > 0 &&
                          providerMatIds.has(String(b.material));
                        const hasReturnOrDisposal =
                          Boolean(b.return_type) ||
                          parseFloat(b.return_amount || 0) > 0 ||
                          parseFloat(b.return_qty || 0) > 0 ||
                          (Boolean(b.disposal_type) &&
                            b.disposal_type !== "NONE");
                        return (
                          (matchPr ||
                            matchMat ||
                            Boolean(localMovByBatchId[String(b.id)])) &&
                          hasReturnOrDisposal
                        );
                      });

                      const backendDeductedAmt =
                        row.return_amount !== undefined &&
                        row.return_amount !== null
                          ? parseFloat(row.return_amount || 0)
                          : backendMovBatches.reduce(
                              (sum, b) =>
                                sum + (parseFloat(b.return_amount) || 0),
                              0,
                            );

                      const localOnlyDeductedAmt = localMovs
                        .filter(
                          (m) =>
                            !backendMovBatches.some(
                              (b) => String(b.id) === String(m.batch_id),
                            ),
                        )
                        .reduce(
                          (sum, m) => sum + (parseFloat(m.return_amount) || 0),
                          0,
                        );

                      const totalDeductedAmt =
                        backendDeductedAmt + localOnlyDeductedAmt;
                      const rawTotalAmt = parseFloat(row.grand_total || 0);
                      const netApTotal =
                        row.net_grand_total !== undefined &&
                        row.net_grand_total !== null &&
                        localOnlyDeductedAmt === 0
                          ? parseFloat(row.net_grand_total || 0)
                          : Math.max(rawTotalAmt - totalDeductedAmt, 0);
                      const hasAnyAnomaly =
                        localMovs.length > 0 || backendMovBatches.length > 0;

                      return (
                        <React.Fragment key={provKey}>
                          <tr
                            onClick={() => toggleApProviderRow(provKey)}
                            className={`hover:bg-blue-50/40 cursor-pointer transition-colors ${
                              hasAnyAnomaly ? "bg-rose-50/20" : ""
                            }`}
                          >
                            <td className="py-4 px-5 font-bold text-slate-900">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`w-6 h-6 rounded-full bg-slate-100/90 flex items-center justify-center transition-transform shrink-0 ${
                                    isExpanded
                                      ? "rotate-180 text-blue-600 bg-blue-50"
                                      : "text-slate-400"
                                  }`}
                                >
                                  <ChevronDown size={14} />
                                </span>
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-extrabold text-slate-900">
                                      {row.provider_name}
                                    </span>
                                    {hasAnyAnomaly && (
                                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200/80">
                                        含異動批號
                                      </span>
                                    )}
                                  </div>
                                  <span className="mt-1 inline-block px-2.5 py-0.5 text-[11px] bg-slate-100/90 text-slate-600 rounded-full font-semibold">
                                    {items.length} 筆入庫明細
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-semibold text-slate-500">
                              ${formatMoney(rawTotalAmt)}
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-bold text-rose-600">
                              {totalDeductedAmt > 0
                                ? `−$${formatMoney(totalDeductedAmt)}`
                                : "$0"}
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-extrabold text-emerald-700 text-base md:text-lg">
                              ${formatMoney(netApTotal)}
                            </td>
                            <td
                              className="py-4 px-5 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handleOpenApMovementModal(row)}
                                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-full text-xs font-bold shadow-2xs transition-all inline-flex items-center gap-1.5 active:scale-95 whitespace-nowrap"
                              >
                                <RefreshCw size={13} strokeWidth={2.4} /> 退貨 /
                                折讓
                              </button>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/70">
                              <td colSpan="5" className="p-4 md:px-6 space-y-4">
                                {/* 重點區塊：有異動或退貨折讓的批號 */}
                                <div className="bg-gradient-to-br from-rose-50/60 via-white to-amber-50/40 rounded-2xl border border-rose-200/80 p-4 shadow-2xs space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-100 pb-2.5">
                                    <div className="flex items-center gap-2">
                                      <AlertCircle
                                        size={15}
                                        className="text-rose-600 shrink-0"
                                      />
                                      <span className="text-xs font-extrabold text-slate-800">
                                        異動 / 退貨 / 折讓批號明細
                                      </span>
                                    </div>
                                  </div>

                                  {localMovs.length === 0 &&
                                  backendMovBatches.length === 0 ? (
                                    <div className="text-xs text-slate-400 font-medium py-2">
                                      此供應商目前無退貨／折讓或批號處置異動紀錄
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5">
                                      {backendMovBatches.map((b) => {
                                        const localM =
                                          localMovByBatchId[String(b.id)];
                                        const retType =
                                          b.return_type ||
                                          localM?.movement_type ||
                                          "";
                                        const dispCode =
                                          b.disposal_type &&
                                          b.disposal_type !== "NONE"
                                            ? b.disposal_type
                                            : localM?.disposal_type;
                                        const retAmt =
                                          parseFloat(b.return_amount || 0) > 0
                                            ? parseFloat(b.return_amount || 0)
                                            : parseFloat(
                                                localM?.return_amount || 0,
                                              );
                                        const retQty =
                                          parseFloat(b.return_qty || 0) > 0
                                            ? parseFloat(b.return_qty || 0)
                                            : parseFloat(
                                                localM?.return_qty || 0,
                                              );
                                        const noteText = (
                                          b.note ||
                                          localM?.detail ||
                                          ""
                                        ).trim();

                                        return (
                                          <div
                                            key={`ap-b-${b.id}`}
                                            className="bg-white/95 rounded-xl border border-rose-200/80 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                                          >
                                            <div className="space-y-1 min-w-0">
                                              <div className="flex flex-wrap items-center gap-2">
                                                {retType && (
                                                  <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                                      retType === "RETURN"
                                                        ? "bg-rose-50 text-rose-700 border-rose-200"
                                                        : "bg-amber-50 text-amber-800 border-amber-200"
                                                    }`}
                                                  >
                                                    {retType === "RETURN"
                                                      ? "退貨異動"
                                                      : "折讓異動"}
                                                  </span>
                                                )}
                                                <span className="font-mono font-extrabold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-full">
                                                  批號：{b.batch_number}
                                                </span>
                                                {dispCode &&
                                                  dispCode !== "NONE" && (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                                      處置：
                                                      {DISPOSAL_LABEL_MAP[
                                                        dispCode
                                                      ] ||
                                                        b.disposal_type_display ||
                                                        dispCode}
                                                    </span>
                                                  )}
                                              </div>
                                              <div className="text-slate-700 font-semibold">
                                                {b.material_name || "物料"}
                                              </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-4 font-mono shrink-0">
                                              <div className="text-right">
                                                <div className="text-[10px] font-sans text-slate-700 font-semibold">
                                                  扣減貨量
                                                </div>
                                                <div className="font-bold text-lg text-amber-800">
                                                  {formatMoney(retQty)}{" "}
                                                  {b.unit || "KG"}
                                                </div>
                                              </div>
                                              <div className="text-right">
                                                <div className="text-[10px] font-sans text-slate-700 font-semibold">
                                                  扣減金額
                                                </div>
                                                <div className="font-bold text-lg text-rose-600">
                                                  ${formatMoney(retAmt)}
                                                </div>
                                              </div>
                                              <div className="text-right">
                                                <div className="text-[10px] font-sans text-slate-700 font-semibold">
                                                  剩餘庫存
                                                </div>
                                                <div className="font-bold text-lg text-slate-700">
                                                  {formatMoney(b.remaining_qty)}{" "}
                                                  {b.unit || "KG"}
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}

                                      {localMovs
                                        .filter(
                                          (m) =>
                                            !backendMovBatches.some(
                                              (b) =>
                                                String(b.id) ===
                                                String(m.batch_id),
                                            ),
                                        )
                                        .map((mov) => {
                                          const isRet =
                                            mov.movement_type === "RETURN";
                                          const hasDisp =
                                            Boolean(mov.disposal_type) &&
                                            mov.disposal_type !== "NONE";
                                          return (
                                            <div
                                              key={mov.id}
                                              className="bg-white/95 rounded-xl border border-rose-200/70 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                                            >
                                              <div className="space-y-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                  <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                                      isRet
                                                        ? "bg-rose-50 text-rose-700 border-rose-200"
                                                        : "bg-amber-50 text-amber-800 border-amber-200"
                                                    }`}
                                                  >
                                                    {isRet
                                                      ? "退貨異動"
                                                      : "折讓異動"}
                                                  </span>
                                                  <span className="font-mono font-extrabold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-full">
                                                    批號：{mov.batch_number}
                                                  </span>
                                                  {hasDisp && (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                                      處置：
                                                      {DISPOSAL_LABEL_MAP[
                                                        mov.disposal_type
                                                      ] || mov.disposal_type}
                                                    </span>
                                                  )}
                                                  <span className="font-mono text-slate-400">
                                                    {mov.movement_date}
                                                  </span>
                                                </div>
                                                <div className="text-slate-700 font-semibold">
                                                  {mov.material_name || "物料"}
                                                  {mov.detail ? (
                                                    <span className="ml-2 text-rose-700 font-bold">
                                                      ｜原因：{mov.detail}
                                                    </span>
                                                  ) : null}
                                                </div>
                                              </div>

                                              <div className="flex items-center gap-4 font-mono shrink-0">
                                                <div className="text-right">
                                                  <div className="text-[10px] font-sans text-slate-400 font-semibold">
                                                    扣減貨量
                                                  </div>
                                                  <div className="font-bold text-amber-800">
                                                    −
                                                    {formatMoney(
                                                      mov.return_qty,
                                                    )}{" "}
                                                    {mov.unit || "KG"}
                                                  </div>
                                                </div>
                                                <div className="text-right">
                                                  <div className="text-[10px] font-sans text-slate-400 font-semibold">
                                                    扣減金額
                                                  </div>
                                                  <div className="font-extrabold text-sm text-rose-600">
                                                    −$
                                                    {formatMoney(
                                                      mov.return_amount,
                                                    )}
                                                  </div>
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })}
                                    </div>
                                  )}
                                </div>

                                {/* 入庫明細與金額小計 */}
                                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden w-full">
                                  <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200/70 flex flex-wrap justify-between items-center gap-2">
                                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                                      入庫明細
                                    </span>
                                    <div className="flex items-center gap-4 text-xs font-mono font-bold">
                                      <span className="text-slate-500">
                                        原應付：${formatMoney(rawTotalAmt)}
                                      </span>
                                      <span className="text-rose-600">
                                        折讓/退貨：−$
                                        {formatMoney(totalDeductedAmt)}
                                      </span>
                                      <span className="text-emerald-700 font-extrabold">
                                        扣減後淨額：${formatMoney(netApTotal)}
                                      </span>
                                    </div>
                                  </div>
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="border-b border-slate-200/70 text-slate-400 font-bold bg-slate-50/40">
                                        <th className="py-3 px-4">請購單號</th>
                                        <th className="py-3 px-4">申請日期</th>
                                        <th className="py-3 px-4">物料名稱</th>
                                        <th className="py-3 px-4 text-right">
                                          入庫數量
                                        </th>
                                        <th className="py-3 px-4 text-right">
                                          入庫批號
                                        </th>
                                        <th className="py-3 px-4 text-right">
                                          採購單價
                                        </th>
                                        <th className="py-3 px-4 text-right">
                                          小計金額
                                        </th>
                                        <th className="py-3 px-4">備註</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {items.map((it, iIdx) => {
                                        const matchedBatches = extractArrayData(
                                          batches,
                                        ).filter((b) => {
                                          if (
                                            String(b.material) !==
                                            String(it.material_id)
                                          ) {
                                            return false;
                                          }
                                          const prId =
                                            b.source_pr_item_detail
                                              ?.requisition_id;
                                          return (
                                            prId !== undefined &&
                                            prId !== null &&
                                            String(prId) ===
                                              String(it.requisition_id)
                                          );
                                        });

                                        const fallbackBatches =
                                          matchedBatches.length > 0
                                            ? matchedBatches
                                            : extractArrayData(batches).filter(
                                                (b) =>
                                                  String(b.material) ===
                                                  String(it.material_id),
                                              );

                                        const batchNotes = Array.from(
                                          new Set(
                                            fallbackBatches
                                              .map((b) =>
                                                typeof b.note === "string"
                                                  ? b.note.trim()
                                                  : "",
                                              )
                                              .filter(Boolean),
                                          ),
                                        );

                                        const noteDisplay =
                                          batchNotes.length > 0
                                            ? batchNotes.join("；")
                                            : it.remark || "-";

                                        return (
                                          <tr
                                            key={it.item_id || iIdx}
                                            className="hover:bg-slate-50 transition-colors"
                                          >
                                            <td className="py-3 px-4 font-mono font-bold text-slate-800">
                                              {it.requisition_id}
                                            </td>
                                            <td className="py-3 px-4 font-mono text-slate-600">
                                              {it.request_date}
                                            </td>
                                            <td className="py-3 px-4 font-bold text-slate-700">
                                              {it.material_name || "-"}
                                            </td>
                                            <td className="py-3 px-4 text-right font-mono font-bold text-slate-600">
                                              {formatMoney(it.quantity)}
                                            </td>
                                            <td className="py-3 px-4 align-middle text-left md:text-right">
                                              {Array.isArray(
                                                it.batch_numbers,
                                              ) &&
                                              it.batch_numbers.length > 0 ? (
                                                <div className="flex flex-wrap items-center justify-start md:justify-end gap-1.5 max-w-[240px] md:max-w-[320px] ml-0 md:ml-auto">
                                                  {it.batch_numbers.map(
                                                    (batchNo, idx) => (
                                                      <span
                                                        key={`${batchNo}-${idx}`}
                                                        title={batchNo}
                                                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold tracking-tight text-slate-700 bg-slate-100/90 border border-slate-200/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] whitespace-nowrap transition-colors hover:bg-white hover:border-slate-300"
                                                      >
                                                        {batchNo}
                                                      </span>
                                                    ),
                                                  )}
                                                </div>
                                              ) : (
                                                <span className="text-xs font-mono text-slate-400">
                                                  —
                                                </span>
                                              )}
                                            </td>
                                            <td className="py-3 px-4 text-right font-mono font-bold text-slate-700">
                                              ${formatMoney(it.purchased_price)}
                                            </td>
                                            <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-700">
                                              ${formatMoney(it.item_total)}
                                            </td>
                                            <td
                                              className="py-3 px-4 text-slate-500"
                                              title={noteDisplay}
                                            >
                                              {noteDisplay}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : reportSubTab === "DEBT" ? (
          /* 🌟 客戶累積欠款總覽：純金額加總的簡單 list（還原至前一版乾淨設計） */
          <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[720px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    <th className="py-4 px-6 w-[25%]">客戶編號</th>
                    <th className="py-4 px-6 w-[35%]">客戶名稱</th>
                    <th className="py-4 px-6 text-right">當月總應收</th>
                    <th className="py-4 px-6 text-right">當月總已收</th>
                    <th className="py-4 px-6 text-right text-rose-600">
                      累積欠額
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan="5"
                        className="p-16 text-center text-slate-400 font-bold"
                      >
                        資料載入中...
                      </td>
                    </tr>
                  ) : filteredDebtData.length === 0 ? (
                    <tr>
                      <td
                        colSpan="5"
                        className="p-16 text-center text-slate-400 font-bold"
                      >
                        目前無客戶欠款
                      </td>
                    </tr>
                  ) : (
                    filteredDebtData.map((row) => (
                      <tr
                        key={row.customer_id}
                        className="hover:bg-rose-50/30 transition-colors"
                      >
                        <td className="py-4 px-6 font-mono font-bold text-slate-700">
                          {row.customer_code}
                        </td>
                        <td className="py-4 px-6 font-bold text-slate-900">
                          {row.customer_name}
                        </td>
                        <td className="py-4 px-6 text-right font-mono font-semibold text-slate-500">
                          ${formatMoney(row.total_ar)}
                        </td>
                        <td className="py-4 px-6 text-right font-mono font-semibold text-emerald-600">
                          ${formatMoney(row.total_paid)}
                        </td>
                        <td className="py-4 px-6 text-right font-mono font-extrabold text-rose-600 text-base md:text-lg">
                          <span className="flex items-center justify-end gap-2">
                            {row.accumulated_debt > 0 && (
                              <AlertCircle size={16} />
                            )}
                            ${formatMoney(row.accumulated_debt)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* 🌟 應收貨款 (AR) */
          <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[880px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    <th className="py-4 px-5 w-[25%]">客戶名稱</th>
                    <th className="py-4 px-5 text-right">區間未稅總額</th>
                    <th className="py-4 px-5 text-right">營業稅</th>
                    <th className="py-4 px-5 text-right text-blue-600">
                      區間含稅總額
                    </th>
                    <th className="py-4 px-5 text-right text-emerald-600">
                      已收金額(含折讓與已退金額)
                    </th>
                    <th className="py-4 px-5 text-right text-rose-600">
                      尚欠金額
                    </th>
                    <th className="py-4 px-5 text-center w-[140px]">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="p-16 text-center text-slate-400 font-bold"
                      >
                        資料載入中...
                      </td>
                    </tr>
                  ) : arData.length === 0 ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="p-16 text-center text-slate-400 font-bold"
                      >
                        此區間查無符合條件的銷貨單紀錄
                      </td>
                    </tr>
                  ) : (
                    arData.map((row) => {
                      const isExpanded = expandedArCustomers.has(
                        row.customer_code,
                      );
                      const notes = row.delivery_notes || [];

                      return (
                        <React.Fragment key={row.customer_code}>
                          <tr
                            onClick={() =>
                              toggleArCustomerRow(row.customer_code)
                            }
                            className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                          >
                            <td className="py-4 px-5 font-bold text-slate-900">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`w-6 h-6 rounded-full bg-slate-100/90 flex items-center justify-center transition-transform shrink-0 ${
                                    isExpanded
                                      ? "rotate-180 text-blue-600 bg-blue-50"
                                      : "text-slate-400"
                                  }`}
                                >
                                  <ChevronDown size={14} />
                                </span>
                                <div>
                                  <span className="font-mono text-xs text-slate-400">
                                    [{row.customer_code}]
                                  </span>
                                  <div className="font-extrabold text-slate-900">
                                    {row.customer_name}
                                  </div>
                                  <span className="mt-1 inline-block px-2.5 py-0.5 text-[11px] bg-slate-100/90 text-slate-600 rounded-full font-semibold">
                                    {notes.length} 筆銷貨單
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-semibold text-slate-500">
                              ${formatMoney(row.total_sales_amount)}
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-semibold text-slate-500">
                              {formatMoney(
                                row.customer_should_impose_tax
                                  ? row.total_tax_amount
                                  : 0,
                              )}
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-extrabold text-blue-700 text-base">
                              {formatMoney(
                                row.customer_should_impose_tax
                                  ? row.grand_total
                                  : row.total_sales_amount,
                              )}
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-bold text-emerald-600">
                              ${formatMoney(row.total_paid_amount)}
                            </td>
                            <td className="py-4 px-5 text-right font-mono font-extrabold text-rose-600 text-base">
                              ${formatMoney(row.total_unpaid_amount)}
                            </td>
                            <td
                              className="py-4 px-5 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setIsPrintAllSummary(false);
                                  setIsPrintApSummary(false);
                                  setPrintCustomerData(row);
                                  setTimeout(() => window.print(), 200);
                                }}
                                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-full text-xs font-bold shadow-2xs transition-all inline-flex items-center gap-1.5 active:scale-95"
                              >
                                <Printer size={13} /> 預覽單據
                              </button>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/70">
                              <td colSpan="7" className="p-4 md:px-6">
                                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden w-full">
                                  <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200/70 flex justify-between items-center">
                                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                                      銷貨單明細 ({row.customer_name})
                                    </span>
                                  </div>
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="border-b border-slate-200/70 text-slate-400 font-bold bg-slate-50/40">
                                        <th className="py-3 px-4">銷貨單號</th>
                                        <th className="py-3 px-4">單據日期</th>
                                        <th className="py-3 px-4">
                                          產品名稱 / 規格
                                        </th>
                                        <th className="py-3 px-4 text-right">
                                          出貨數量
                                        </th>
                                        <th className="py-3 px-4 text-right">
                                          含稅總額
                                        </th>
                                        <th className="py-3 px-4 text-right">
                                          已收金額
                                        </th>
                                        <th className="py-3 px-4 text-right">
                                          尚欠金額
                                        </th>
                                        <th className="py-3 px-4 text-center">
                                          付款狀態
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {notes.map((dn) => {
                                        const badge =
                                          STATUS_BADGE_MAP[dn.payment_status] ||
                                          STATUS_BADGE_MAP.UNPAID;
                                        const hasCurrentPeriodMovement =
                                          Boolean(
                                            dn.return_type &&
                                            isDateInRange(
                                              dn.return_date || dn.created_at,
                                              startDate,
                                              endDate,
                                            ),
                                          );
                                        return (
                                          <React.Fragment key={dn.id}>
                                            <tr className="hover:bg-slate-50 transition-colors">
                                              <td className="py-3 px-4 font-mono font-bold text-slate-800">
                                                {dn.note_number}
                                              </td>
                                              <td className="py-3 px-4 font-mono text-slate-600">
                                                {dn.note_date}
                                              </td>
                                              <td className="py-3 px-4 font-bold text-slate-700">
                                                {dn.product_name || "-"}
                                                {dn.spec && (
                                                  <span className="ml-1.5 text-slate-400 font-normal">
                                                    ({dn.spec})
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-3 px-4 text-right font-mono font-bold text-slate-600">
                                                {dn.quantity} {dn.unit}
                                              </td>
                                              <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">
                                                ${formatMoney(dn.grand_total)}
                                              </td>
                                              <td className="py-3 px-4 text-right font-mono font-bold text-emerald-600">
                                                ${formatMoney(dn.paid_amount)}
                                              </td>
                                              <td className="py-3 px-4 text-right font-mono font-extrabold text-rose-600">
                                                ${formatMoney(dn.unpaid_amount)}
                                              </td>
                                              <td className="py-3 px-4 text-center">
                                                <span
                                                  className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.className}`}
                                                >
                                                  {badge.label}
                                                </span>
                                              </td>
                                            </tr>

                                            {hasCurrentPeriodMovement && (
                                              <tr className="bg-rose-50/20">
                                                <td
                                                  colSpan="8"
                                                  className="px-4 pb-3.5 pt-1"
                                                >
                                                  <DeliveryNoteAnomalyVerticalCard
                                                    dn={dn}
                                                  />
                                                </td>
                                              </tr>
                                            )}
                                          </React.Fragment>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {/* 🌟 應付貨款退貨 / 折讓 Modal */}
        {apMovementModal.isOpen && (
          <div className="fixed inset-0 z-[80] bg-slate-900/45 backdrop-blur-sm flex justify-center items-center p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-[28px] shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200/80 animate-in zoom-in-95 duration-150">
              <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/70 shrink-0">
                <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                    <RefreshCw size={16} strokeWidth={2.4} />
                  </span>
                  <span>應付貨款退貨 / 折讓</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setApMovementModal(initialApMovementModal)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100/80 text-slate-500 hover:text-slate-800 hover:bg-slate-200/80 text-lg font-bold transition-colors"
                >
                  ×
                </button>
              </div>

              <form
                onSubmit={handleSaveApMovement}
                className="p-5 md:p-6 space-y-5 overflow-y-auto custom-scrollbar"
              >
                <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      供應商
                    </span>
                    <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                      {apMovementModal.providerName || "-"}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">
                    送出後將自動扣除所選批號庫存
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">
                      異動類型 *
                    </label>
                    <div className="flex gap-4 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-sm text-slate-800">
                        <input
                          type="radio"
                          name="apMovementType"
                          value="RETURN"
                          checked={apMovementModal.movementType === "RETURN"}
                          onChange={(e) =>
                            setApMovementModal({
                              ...apMovementModal,
                              movementType: e.target.value,
                            })
                          }
                          className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                        />
                        退貨
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-sm text-slate-800">
                        <input
                          type="radio"
                          name="apMovementType"
                          value="ALLOWANCE"
                          checked={apMovementModal.movementType === "ALLOWANCE"}
                          onChange={(e) =>
                            setApMovementModal({
                              ...apMovementModal,
                              movementType: e.target.value,
                            })
                          }
                          className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                        />
                        折讓
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                      批號處置狀態
                    </label>
                    <CustomSelect
                      options={[
                        { label: "不處理", value: "NONE_ACTION" },
                        { label: "報廢", value: "SCRAP" },
                        { label: "歸零", value: "ZERO" },
                        { label: "停用", value: "DISABLE" },
                      ]}
                      value={apMovementModal.disposalType}
                      onChange={(val) =>
                        setApMovementModal({
                          ...apMovementModal,
                          disposalType: val,
                        })
                      }
                      placeholder="不處理"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    選擇批號 *
                  </label>
                  <CustomSelect
                    searchable
                    searchPlaceholder="搜尋批號或物料..."
                    options={availableApBatches.map((b) => {
                      const isBatchDisposed =
                        (Boolean(b.disposal_type) &&
                          b.disposal_type !== "NONE") ||
                        b.is_active === false;
                      const disposalLabel =
                        DISPOSAL_LABEL_MAP[b.disposal_type] ||
                        b.disposal_type_display ||
                        b.disposal_type;
                      const badgeText = isBatchDisposed
                        ? `【${disposalLabel}】`
                        : "";
                      return {
                        value: String(b.id),
                        code: b.batch_number || "",
                        name: b.material_name || "",
                        label: `${badgeText}${b.batch_number}（${b.material_name || ""}｜剩餘 ${formatMoney(b.remaining_qty)} ${b.unit || "KG"}）`,
                      };
                    })}
                    value={apMovementModal.selectedBatchId}
                    onChange={(val) => {
                      const targetBatch = availableApBatches.find(
                        (b) => String(b.id) === String(val),
                      );
                      const prefill = getBatchPrefillValues(
                        targetBatch,
                        apMovementModal.providerId,
                      );
                      setApMovementModal({
                        ...apMovementModal,
                        selectedBatchId: val,
                        ...prefill,
                      });
                    }}
                    placeholder="請選擇批號..."
                  />

                  {selectedApBatch && (
                    <div className="mt-2.5">
                      {isLoadingApBatchUsage ? (
                        <div className="inline-flex items-center gap-2 text-xs text-slate-400 font-medium py-1">
                          <Loader2
                            size={13}
                            className="animate-spin text-blue-500"
                          />
                          <span>正在檢查所選批號使用中的單據...</span>
                        </div>
                      ) : isSelectedApBatchBlocked ? (
                        <div className="bg-rose-50/85 border border-rose-200/90 rounded-2xl p-3.5 space-y-2.5">
                          <div className="flex items-start gap-2 text-xs font-extrabold text-rose-800">
                            <Lock
                              size={14}
                              className="text-rose-600 shrink-0 mt-0.5"
                            />
                            <span>
                              此批號目前正被以下單據使用中，無法執行操作（請先於單據內替換批號）
                            </span>
                          </div>

                          {selectedApBatchUsage.affected_mrps.length > 0 && (
                            <div className="flex items-start gap-2.5">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 w-24 shrink-0 pt-0.5">
                                <FileText size={13} />
                                <span>客戶訂購單</span>
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {selectedApBatchUsage.affected_mrps.map(
                                  (mrpEntry) => {
                                    const [mrpPk, mrpCode] = Array.isArray(
                                      mrpEntry,
                                    )
                                      ? mrpEntry
                                      : [mrpEntry, mrpEntry];
                                    const displayCode = mrpCode || mrpPk;
                                    return (
                                      <a
                                        key={`ap-mrp-${mrpPk}-${displayCode}`}
                                        href={`/requirement?tab=view&order=${encodeURIComponent(displayCode)}#mrp-${encodeURIComponent(displayCode)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white text-indigo-700 border border-indigo-200/80 hover:bg-indigo-50 font-mono text-xs font-semibold transition-colors"
                                      >
                                        <span>{displayCode}</span>
                                        <ExternalLink size={11} />
                                      </a>
                                    );
                                  },
                                )}
                              </div>
                            </div>
                          )}

                          {selectedApBatchUsage.affected_production_orders
                            .length > 0 && (
                            <div className="flex items-start gap-2.5">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 w-24 shrink-0 pt-0.5">
                                <Factory size={13} />
                                <span>生產單</span>
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {selectedApBatchUsage.affected_production_orders.map(
                                  (poEntry) => {
                                    const [poPk, poNumber] = Array.isArray(
                                      poEntry,
                                    )
                                      ? poEntry
                                      : [poEntry, poEntry];
                                    return (
                                      <a
                                        key={`ap-po-${poPk}`}
                                        href={`/production/${encodeURIComponent(poPk)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white text-purple-700 border border-purple-200/80 hover:bg-purple-50 font-mono text-xs font-semibold transition-colors"
                                      >
                                        <span>{poNumber || `#${poPk}`}</span>
                                        <ExternalLink size={11} />
                                      </a>
                                    );
                                  },
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/70 p-4 rounded-2xl border border-slate-200/70">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                      {apMovementModal.movementType === "RETURN"
                        ? "退回貨量 *"
                        : "退回貨量"}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required={apMovementModal.movementType === "RETURN"}
                      value={apMovementModal.returnQty}
                      onChange={(e) =>
                        setApMovementModal({
                          ...apMovementModal,
                          returnQty: e.target.value,
                        })
                      }
                      placeholder="0"
                      className="w-full h-11 px-3.5 bg-white border border-slate-200/90 rounded-xl text-sm font-mono font-extrabold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                      {apMovementModal.movementType === "ALLOWANCE"
                        ? "折讓金額 *"
                        : "退貨金額"}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                        $
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={apMovementModal.returnAmount}
                        onChange={(e) =>
                          setApMovementModal({
                            ...apMovementModal,
                            returnAmount: e.target.value,
                          })
                        }
                        placeholder="0"
                        className="w-full h-11 pl-8 pr-3.5 bg-white border border-slate-200/90 rounded-xl text-sm font-mono font-extrabold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    異動原因 / 備註
                  </label>
                  <textarea
                    rows={3}
                    value={apMovementModal.detail}
                    onChange={(e) =>
                      setApMovementModal({
                        ...apMovementModal,
                        detail: e.target.value,
                      })
                    }
                    placeholder="請輸入退貨或折讓原因..."
                    className="w-full px-4 py-2.5 border border-slate-200/90 rounded-2xl text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 resize-none"
                  />
                </div>

                <div className="pt-3 flex justify-end gap-2.5 border-t border-slate-100 shrink-0">
                  <button
                    type="button"
                    onClick={() => setApMovementModal(initialApMovementModal)}
                    className="px-5 py-2.5 text-slate-600 bg-slate-100/90 hover:bg-slate-200/80 text-xs md:text-sm font-bold rounded-full transition-colors"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={
                      apMovementModal.isSubmitting ||
                      isLoadingApBatchUsage ||
                      isSelectedApBatchBlocked
                    }
                    className="px-6 py-2.5 text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-xs md:text-sm font-bold rounded-full shadow-2xs transition-all active:scale-95"
                  >
                    {apMovementModal.isSubmitting
                      ? "處理中..."
                      : isSelectedApBatchBlocked
                        ? "批號使用中，無法操作"
                        : "確認送出並扣庫"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMisc = () => {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 bg-white rounded-[24px] border border-slate-200/80 shadow-2xs p-4 md:p-5">
          <DateFilter />
          <button
            type="button"
            onClick={() => {
              setEditingMisc(null);
              setMiscForm(initialMiscForm);
              setIsMiscModalOpen(true);
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-full shadow-[0_4px_12px_rgba(37,99,235,0.25)] transition-all text-xs md:text-sm font-bold flex items-center justify-center gap-2 active:scale-95"
          >
            <Plus size={17} strokeWidth={2.5} /> 紀錄新收支
          </button>
        </div>

        <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                  <th className="py-4 px-5 text-center w-[120px]">日期</th>
                  <th className="py-4 px-5">類型</th>
                  <th className="py-4 px-5">類別 (摘要)</th>
                  <th className="py-4 px-5 text-right">金額</th>
                  <th className="py-4 px-5">備註</th>
                  <th className="py-4 px-5">登錄人</th>
                  <th className="py-4 px-5 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan="7"
                      className="p-16 text-center text-slate-400 font-bold"
                    >
                      資料載入中...
                    </td>
                  </tr>
                ) : miscRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan="7"
                      className="p-16 text-center text-slate-400 font-bold"
                    >
                      此區間無雜支紀錄
                    </td>
                  </tr>
                ) : (
                  miscRecords.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/70 transition-colors group"
                    >
                      <td className="py-4 px-5 text-center font-mono font-bold text-slate-600">
                        {row.transaction_date}
                      </td>
                      <td className="py-4 px-5">
                        <span
                          className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                            row.transaction_type === "INCOME"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                              : "bg-rose-50 text-rose-700 border-rose-200/80"
                          }`}
                        >
                          {row.transaction_type === "INCOME"
                            ? "收入(入零用金)"
                            : "應付費用"}
                        </span>
                      </td>
                      <td className="py-4 px-5 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          {row.category}
                          {row.sub_category && row.sub_category !== "OTHER" && (
                            <span className="px-2.5 py-0.5 bg-slate-100 text-slate-600 rounded-full text-[11px] font-semibold">
                              {row.sub_category}
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-4 px-5 text-right font-mono font-extrabold text-base ${
                          row.transaction_type === "INCOME"
                            ? "text-emerald-600"
                            : "text-slate-800"
                        }`}
                      >
                        {row.transaction_type === "EXPENSE" ? "-" : ""}$
                        {formatMoney(row.amount)}
                      </td>
                      <td
                        className="py-4 px-5 text-slate-500 font-medium max-w-xs truncate"
                        title={row.note}
                      >
                        {row.note || "-"}
                      </td>
                      <td className="py-4 px-5 text-slate-500 text-xs font-bold">
                        {row.creator_name}
                      </td>
                      <td className="py-4 px-5 text-center">
                        <div className="flex w-full justify-center gap-1.5 opacity-70 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMisc(row);
                              setMiscForm({ ...row });
                              setIsMiscModalOpen(true);
                            }}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-full transition-colors"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMisc(row.id)}
                            className="p-2 text-rose-600 hover:bg-rose-50 rounded-full transition-colors"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderPayments = () => {
    const tableData = paymentSubTab === "ALL" ? payments : pendingChecks;
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 bg-white rounded-[24px] border border-slate-200/80 shadow-2xs p-4 md:p-5">
          <div className="flex gap-2 p-1 bg-slate-100/80 rounded-full border border-slate-200/60 w-fit overflow-x-auto">
            <SubTabButton
              label="所有收付款明細"
              isActive={paymentSubTab === "ALL"}
              onClick={() => setPaymentSubTab("ALL")}
            />
            <SubTabButton
              label="待兌現支票匣"
              isActive={paymentSubTab === "PENDING_CHECKS"}
              onClick={() => setPaymentSubTab("PENDING_CHECKS")}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              resetPaymentModal();
              setIsPaymentModalOpen(true);
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-full shadow-[0_4px_12px_rgba(37,99,235,0.25)] transition-all text-xs md:text-sm font-bold flex items-center justify-center gap-2 active:scale-95"
          >
            <Wallet size={17} strokeWidth={2.5} /> 新增金流沖銷
          </button>
        </div>

        <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                  <th className="py-4 px-6 w-[25%]">日期</th>
                  <th className="py-4 px-5">對象名稱</th>
                  <th className="py-4 px-5">收付方式</th>
                  <th className="py-4 px-5 text-right">收付總額</th>
                  <th className="py-4 px-5 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan="5"
                      className="p-16 text-center text-slate-400 font-bold"
                    >
                      資料載入中...
                    </td>
                  </tr>
                ) : tableData.length === 0 ? (
                  <tr>
                    <td
                      colSpan="5"
                      className="p-16 text-center text-slate-400 font-bold"
                    >
                      查無金流紀錄
                    </td>
                  </tr>
                ) : (
                  tableData.map((row) => {
                    const checks = row.checks || [];
                    const writeOffs = row.write_offs || [];
                    const hasUnclearedChecks = checks.some(
                      (c) => !c.is_cleared,
                    );
                    const firstUnclearedCheck = checks.find(
                      (c) => !c.is_cleared,
                    );
                    const isExpandable =
                      row.method_details?.length > 0 ||
                      checks.length > 0 ||
                      writeOffs.length > 0;
                    const isExpanded = expandedPaymentRows.has(row.id);

                    return (
                      <React.Fragment key={row.id}>
                        <tr
                          className={`transition-colors group ${
                            hasUnclearedChecks && paymentSubTab === "ALL"
                              ? "bg-amber-50/30"
                              : ""
                          } ${
                            isExpandable
                              ? "hover:bg-slate-50/80 cursor-pointer"
                              : "hover:bg-slate-50/50"
                          }`}
                          onClick={() =>
                            isExpandable && togglePaymentRow(row.id)
                          }
                        >
                          <td className="py-4 px-6 relative text-left">
                            <div className="flex items-center gap-3">
                              {isExpandable ? (
                                <span
                                  className={`w-6 h-6 rounded-full bg-slate-100/90 flex items-center justify-center transition-transform shrink-0 ${
                                    isExpanded
                                      ? "rotate-180 text-blue-600 bg-blue-50"
                                      : "text-slate-400"
                                  }`}
                                >
                                  <ChevronDown size={14} />
                                </span>
                              ) : (
                                <div className="w-6 shrink-0" />
                              )}
                              <span className="font-mono font-bold text-slate-700">
                                {row.payment_date}
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-5 font-bold text-slate-900">
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full border mr-2 font-bold ${
                                row.partner_type === "CUSTOMER"
                                  ? "bg-blue-50 text-blue-700 border-blue-200/80"
                                  : "bg-purple-50 text-purple-700 border-purple-200/80"
                              }`}
                            >
                              {row.partner_type === "CUSTOMER" ? "收" : "付"}
                            </span>
                            {writeOffs.find(
                              (w) => w.delivery_note_return_type !== null,
                            ) && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full border mr-2 font-bold text-amber-800 bg-amber-50 border-amber-200/80">
                                異常
                              </span>
                            )}
                            {row.partner_type === "CUSTOMER"
                              ? row.customer_name
                              : row.provider_name}
                          </td>
                          <td className="py-4 px-5">
                            <span className="text-xs font-bold text-slate-600 px-3 py-1 bg-slate-100/90 rounded-full border border-slate-200/70">
                              {row.payment_method === "CASH"
                                ? "現金"
                                : row.payment_method === "TRANSFER"
                                  ? "銀行轉帳"
                                  : row.payment_method === "MIXED"
                                    ? "複合收付"
                                    : "支票"}
                            </span>
                          </td>
                          <td
                            className={`py-4 px-5 text-right font-mono font-extrabold text-base ${
                              row.partner_type === "CUSTOMER"
                                ? "text-blue-600"
                                : "text-slate-800"
                            }`}
                          >
                            ${formatMoney(row.amount)}
                          </td>
                          <td className="py-4 px-5 text-center">
                            <div className="flex w-full justify-center gap-2">
                              {hasUnclearedChecks && firstUnclearedCheck && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleClearCheckDirect(
                                      row.id,
                                      firstUnclearedCheck.id,
                                      checkClearDates[firstUnclearedCheck.id] ||
                                        new Date().toISOString().split("T")[0],
                                    );
                                  }}
                                  className="px-3.5 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200/90 hover:bg-emerald-600 hover:text-white rounded-full transition-all text-xs font-bold whitespace-nowrap"
                                >
                                  確認兌現
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeletePayment(row.id);
                                }}
                                className="px-3.5 py-1.5 bg-rose-50 text-rose-700 border border-rose-200/90 hover:bg-rose-600 hover:text-white rounded-full transition-all text-xs font-bold whitespace-nowrap opacity-80 group-hover:opacity-100"
                              >
                                作廢
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/80 border-b border-slate-200/70">
                            <td colSpan={5} className="p-5 md:px-8">
                              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3.5">
                                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 pb-2">
                                    收付款方式組成
                                  </h4>
                                  <div className="space-y-2">
                                    {row.method_details?.length > 0 ? (
                                      row.method_details.map((md, idx) => (
                                        <div
                                          key={idx}
                                          className="flex justify-between items-center py-2.5 px-4 bg-slate-50/80 rounded-xl border border-slate-200/50"
                                        >
                                          <span className="text-xs font-bold text-slate-600">
                                            {md.payment_method === "TRANSFER"
                                              ? "銀行轉帳"
                                              : md.payment_method === "CASH"
                                                ? "現金"
                                                : "支票彙整"}
                                          </span>
                                          <span className="font-mono text-sm font-extrabold text-slate-900">
                                            ${formatMoney(md.amount)}
                                          </span>
                                        </div>
                                      ))
                                    ) : (
                                      <div className="text-xs text-slate-400 font-medium py-3 text-center">
                                        無直接明細
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3.5">
                                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 pb-2">
                                    支票明細
                                  </h4>
                                  <div className="space-y-2.5">
                                    {checks.length > 0 ? (
                                      checks.map((chk) => (
                                        <div
                                          key={chk.id}
                                          className="p-3.5 bg-amber-50/40 border border-amber-200/80 rounded-xl space-y-1.5 text-xs"
                                        >
                                          <div className="flex justify-between items-center font-bold">
                                            <span className="font-mono text-sm text-amber-800">
                                              #{chk.check_number}
                                            </span>
                                            <span className="font-mono text-sm font-extrabold text-slate-900">
                                              ${formatMoney(chk.amount)}
                                            </span>
                                          </div>
                                          <div className="grid grid-cols-2 gap-1 text-slate-600 font-semibold pt-1 items-center">
                                            <div>
                                              銀行: {chk.issuer_bank || "-"}
                                            </div>
                                            <div>
                                              收票日: {chk.received_date || "-"}
                                            </div>
                                            <div>到期日: {chk.due_date}</div>
                                            <div>
                                              {chk.is_cleared
                                                ? `兌現日：${chk.cleared_date || "-"}`
                                                : "待兌現：-"}
                                            </div>
                                          </div>
                                        </div>
                                      ))
                                    ) : (
                                      <div className="text-xs text-slate-400 font-medium py-3 text-center">
                                        無包含支票
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3.5">
                                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 pb-2">
                                    本次沖銷單據明細
                                  </h4>
                                  <div className="space-y-2.5">
                                    {writeOffs.length > 0 ? (
                                      writeOffs.map((wo, idx) => (
                                        <div
                                          key={idx}
                                          className="p-3 bg-blue-50/50 border border-blue-200/70 rounded-xl flex justify-between items-center"
                                        >
                                          <div>
                                            <div className="font-mono font-bold text-slate-900 text-sm">
                                              {wo.delivery_note_number ||
                                                `PR#${wo.purchase_requisition}`}
                                            </div>
                                            <div className="text-[11px] font-semibold text-slate-400">
                                              {wo.delivery_note_date ||
                                                wo.purchase_requisition_date}
                                            </div>
                                          </div>
                                          <div className="text-right">
                                            <div className="font-mono text-blue-700 font-extrabold text-sm">
                                              沖銷 $
                                              {formatMoney(wo.allocated_amount)}
                                            </div>
                                            {wo.delivery_note_grand_total && (
                                              <div className="text-[10px] text-slate-400 font-mono font-bold">
                                                單據總額 $
                                                {formatMoney(
                                                  wo.delivery_note_grand_total,
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      ))
                                    ) : (
                                      <div className="text-xs text-slate-400 font-medium py-3 text-center">
                                        無綁定沖銷單據
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-5 md:p-8 lg:p-10 max-w-[1400px] mx-auto bg-slate-50/60 min-h-screen font-sans text-slate-800 w-full">
      <div className="print:hidden">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-3">
          <div>
            <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 tracking-tight">
              財務與會計中心
            </h2>
            <p className="text-slate-500 mt-1 text-sm font-medium">
              管理應收應付對帳、退貨折讓異動、雜支零用金與金流沖銷
            </p>
          </div>
        </div>

        <div className="inline-flex bg-slate-200/70 backdrop-blur-md p-1 rounded-full mb-7 w-fit shadow-inner border border-slate-200/60 overflow-x-auto max-w-full">
          <TabButton
            label="對帳與欠款"
            icon={FileText}
            isActive={activeTab === "REPORTS"}
            onClick={() => setActiveTab("REPORTS")}
          />
          <TabButton
            label="雜支與零用金"
            icon={Receipt}
            isActive={activeTab === "MISC"}
            onClick={() => setActiveTab("MISC")}
          />
          <TabButton
            label="金流與票據"
            icon={Landmark}
            isActive={activeTab === "PAYMENTS"}
            onClick={() => setActiveTab("PAYMENTS")}
          />
        </div>

        {activeTab === "REPORTS" && renderReports()}
        {activeTab === "MISC" && renderMisc()}
        {activeTab === "PAYMENTS" && renderPayments()}
      </div>

      {/* 🌟 貨品異動 (退貨/折讓) Modal */}
      {goodsMovementModal.isOpen && (
        <div className="fixed inset-0 z-[80] bg-slate-900/45 backdrop-blur-sm flex justify-center items-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-[28px] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200/80 animate-in zoom-in-95 duration-150">
            <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/70 shrink-0">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <RefreshCw size={16} strokeWidth={2.4} />
                </span>
                <span>銷貨單貨品異動</span>
              </h3>
              <button
                type="button"
                onClick={() => setGoodsMovementModal(initialGoodsMovementModal)}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100/80 text-slate-500 hover:text-slate-800 hover:bg-slate-200/80 text-lg font-bold transition-colors"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleSaveGoodsMovement}
              className="p-5 md:p-6 space-y-5 overflow-y-auto custom-scrollbar"
            >
              {/* 單據與重量／包材規格參考 */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50/80 p-4 rounded-2xl border border-slate-200/70">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    銷貨單號
                  </span>
                  <div className="text-sm font-mono font-extrabold text-slate-900 mt-0.5">
                    {goodsMovementModal.noteNumber || "-"}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    生產單號
                  </span>
                  <div className="text-sm font-mono font-extrabold text-slate-900 mt-0.5">
                    {goodsMovementModal.productionOrderNumber}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    規格 / 重量參考
                  </span>
                  <div className="text-sm font-bold text-slate-700 truncate mt-0.5">
                    {goodsMovementModal.spec || "-"}
                  </div>
                </div>
              </div>

              {/* 異動類型、日期與金額 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50/70 p-4 rounded-2xl border border-slate-200/70">
                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">
                    異動類型 *
                  </label>
                  <div className="flex gap-4 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-sm text-slate-800">
                      <input
                        type="radio"
                        name="returnType"
                        value="RETURN"
                        checked={goodsMovementModal.returnType === "RETURN"}
                        onChange={(e) =>
                          setGoodsMovementModal({
                            ...goodsMovementModal,
                            returnType: e.target.value,
                          })
                        }
                        className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                      />
                      退貨
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-sm text-slate-800">
                      <input
                        type="radio"
                        name="returnType"
                        value="ALLOWANCE"
                        checked={goodsMovementModal.returnType === "ALLOWANCE"}
                        onChange={(e) =>
                          setGoodsMovementModal({
                            ...goodsMovementModal,
                            returnType: e.target.value,
                          })
                        }
                        className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                      />
                      折讓
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    異動日期 *
                  </label>
                  <input
                    type="date"
                    required
                    value={goodsMovementModal.returnDate}
                    onChange={(e) =>
                      setGoodsMovementModal({
                        ...goodsMovementModal,
                        returnDate: e.target.value,
                      })
                    }
                    className="w-full h-11 px-3.5 bg-white border border-slate-200/90 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                    {goodsMovementModal.returnType === "ALLOWANCE"
                      ? "折讓金額"
                      : "退貨金額"}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                      $
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={goodsMovementModal.returnAmount}
                      onChange={(e) =>
                        setGoodsMovementModal({
                          ...goodsMovementModal,
                          returnAmount: e.target.value,
                        })
                      }
                      placeholder="0"
                      className="w-full h-11 pl-8 pr-3.5 bg-white border border-slate-200/90 rounded-xl text-sm font-mono font-extrabold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                    />
                  </div>
                </div>
              </div>

              {/* 異動品項選擇 */}
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-2 uppercase tracking-wider">
                  品項選擇（勾選異動品項） *
                </label>
                <div className="space-y-2 max-h-36 overflow-y-auto custom-scrollbar">
                  {goodsMovementModal.availableItems.map((item) => {
                    const isChecked =
                      goodsMovementModal.selectedItemIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border cursor-pointer transition-all select-none ${
                          isChecked
                            ? "bg-blue-50/70 border-blue-300 text-slate-900"
                            : "bg-slate-50/70 border-slate-200/80 text-slate-500"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setGoodsMovementModal((prev) => ({
                                ...prev,
                                selectedItemIds: checked
                                  ? [...prev.selectedItemIds, item.id]
                                  : prev.selectedItemIds.filter(
                                      (id) => id !== item.id,
                                    ),
                              }));
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
                          />
                          <div className="truncate">
                            <span className="text-sm font-bold">
                              {item.product_name}
                            </span>
                            {item.spec && (
                              <span className="ml-1.5 text-xs text-slate-400">
                                ({item.spec})
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-mono font-bold text-slate-600 shrink-0">
                          原出貨: {formatMoney(item.quantity)} {item.unit}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 重點區塊：現場盤點與報廢細節 */}
              <div className="bg-blue-50/35 p-4 md:p-5 rounded-2xl border border-blue-200/70 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                    異動細節（包材盤點與報廢狀況） *
                  </label>
                  <span className="text-[11px] font-semibold text-blue-700">
                    建議註記幾{goodsMovementModal.salesUnit || "箱"}
                    {goodsMovementModal.salesPackUnit
                      ? `／幾${goodsMovementModal.salesPackUnit}`
                      : ""}
                    與破損／污染狀況
                  </span>
                </div>
                <textarea
                  rows={4}
                  required
                  value={goodsMovementModal.returnDetail}
                  onChange={(e) =>
                    setGoodsMovementModal({
                      ...goodsMovementModal,
                      returnDetail: e.target.value,
                    })
                  }
                  placeholder={`例如：現場點收 1 ${goodsMovementModal.salesUnit || "箱"}${goodsMovementModal.salesPackUnit ? `（內含 3 ${goodsMovementModal.salesPackUnit} 破損、2 ${goodsMovementModal.salesPackUnit} 污染）` : " 破損"}，已判定報廢`}
                  className="w-full px-4 py-3 bg-white border border-slate-200/90 rounded-2xl text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 resize-none leading-relaxed"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2.5 border-t border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setGoodsMovementModal(initialGoodsMovementModal)
                  }
                  className="px-5 py-2.5 text-slate-600 bg-slate-100/90 hover:bg-slate-200/80 text-xs md:text-sm font-bold rounded-full transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 text-white bg-blue-600 hover:bg-blue-700 text-xs md:text-sm font-bold rounded-full shadow-2xs transition-all active:scale-95"
                >
                  確認送出異動
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 隱藏式列印樣板 */}
      {isPrintApSummary ? (
        <AllProvidersApSummaryPrintTemplate
          apData={apData}
          batches={batches}
          providers={providers}
          apMovementsByProvider={apMovementsByProvider}
          startDate={startDate}
          endDate={endDate}
        />
      ) : isPrintAllSummary ? (
        <AllCustomersSummaryPrintTemplate
          arData={arData}
          startDate={startDate}
          endDate={endDate}
          debtMap={customerDebtMap}
        />
      ) : (
        <SingleCustomerStatementPrintTemplate
          customerRow={printCustomerData}
          startDate={startDate}
          endDate={endDate}
          debtMap={customerDebtMap}
        />
      )}

      {isMiscModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm overflow-y-auto flex justify-center items-start p-4 pt-12 pb-20">
          <div className="bg-white rounded-[28px] shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200/80">
            <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
              <h3 className="text-lg md:text-xl font-extrabold text-slate-900 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Receipt size={17} />
                </span>
                <span>{editingMisc ? "編輯雜支紀錄" : "紀錄新收支"}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsMiscModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100/80 text-slate-500 hover:text-rose-600 hover:bg-rose-50 text-lg font-bold transition-colors"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSaveMisc} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    收支大項 *
                  </label>
                  <CustomSelect
                    options={[
                      { label: "應付費用", value: "EXPENSE" },
                      { label: "應收費用", value: "INCOME" },
                    ]}
                    value={miscForm.transaction_type}
                    onChange={(v) =>
                      setMiscForm({ ...miscForm, transaction_type: v })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    次項分類 *
                  </label>
                  <CustomSelect
                    options={[
                      { label: "修繕", value: "FIX" },
                      { label: "水電", value: "FACILITY" },
                      { label: "人事", value: "LABOR" },
                      { label: "佣金", value: "COMMISSION" },
                      { label: "設備", value: "EQUIPPMENT" },
                      { label: "其他", value: "OTHER" },
                    ]}
                    value={miscForm.sub_category}
                    onChange={(v) =>
                      setMiscForm({ ...miscForm, sub_category: v })
                    }
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                  日期 *
                </label>
                <input
                  type="date"
                  required
                  value={miscForm.transaction_date}
                  onChange={(e) =>
                    setMiscForm({
                      ...miscForm,
                      transaction_date: e.target.value,
                    })
                  }
                  className="w-full h-11 px-4 border border-slate-200/90 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                  金額 *
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">
                    $
                  </span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={miscForm.amount}
                    onChange={(e) =>
                      setMiscForm({ ...miscForm, amount: e.target.value })
                    }
                    className="w-full h-11 pl-8 pr-4 border border-slate-200/90 rounded-xl text-lg font-mono font-extrabold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                    placeholder="0"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                  類別摘要 *
                </label>
                <input
                  type="text"
                  required
                  value={miscForm.category}
                  onChange={(e) =>
                    setMiscForm({ ...miscForm, category: e.target.value })
                  }
                  placeholder="例如: 電話費、購買文具"
                  className="w-full h-11 px-4 border border-slate-200/90 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                  備註說明
                </label>
                <textarea
                  value={miscForm.note}
                  onChange={(e) =>
                    setMiscForm({ ...miscForm, note: e.target.value })
                  }
                  rows="3"
                  className="w-full px-4 py-2.5 border border-slate-200/90 rounded-2xl text-sm font-medium text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 resize-none"
                  placeholder="選填..."
                />
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsMiscModalOpen(false)}
                  className="px-5 py-2.5 text-slate-600 bg-slate-100/90 hover:bg-slate-200/80 text-xs md:text-sm font-bold rounded-full transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-7 py-2.5 text-white bg-blue-600 hover:bg-blue-700 text-xs md:text-sm font-bold rounded-full shadow-2xs transition-all active:scale-95"
                >
                  儲存紀錄
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm overflow-y-auto flex justify-center items-start p-4 pt-8 pb-16">
          <div className="bg-white rounded-[28px] shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col border border-slate-200/80">
            <div className="px-6 py-5 border-b border-slate-200/70 flex justify-between items-center bg-white">
              <h3 className="text-lg md:text-xl font-extrabold text-slate-900 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Wallet size={18} />
                </span>
                <span>建立金流沖銷紀錄</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100/80 text-slate-500 hover:text-rose-600 hover:bg-rose-50 text-lg font-bold transition-colors"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="p-5 md:p-6 space-y-6">
              <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-200/70 grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-3 lg:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    交易日期 *
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentGlobal.payment_date}
                    onChange={(e) =>
                      setPaymentGlobal({
                        ...paymentGlobal,
                        payment_date: e.target.value,
                      })
                    }
                    className="w-full h-11 px-3.5 bg-white border border-slate-200/90 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
                <div className="md:col-span-4 lg:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    收付方向 *
                  </label>
                  <CustomSelect
                    options={[
                      { label: "向客戶收款 (應收)", value: "CUSTOMER" },
                      { label: "付給廠商 (應付)", value: "VENDOR" },
                    ]}
                    value={paymentGlobal.partner_type}
                    onChange={(v) =>
                      setPaymentGlobal({
                        ...paymentGlobal,
                        partner_type: v,
                        customer_id: "",
                        provider_id: "",
                      })
                    }
                  />
                </div>
                <div className="md:col-span-5">
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    指定對象 *
                  </label>
                  {paymentGlobal.partner_type === "CUSTOMER" ? (
                    <CustomSelect
                      searchable
                      searchPlaceholder="搜尋客戶名稱或代號..."
                      options={customers.map((c) => ({
                        label: `[${c.code}] ${c.name}`,
                        value: c.id,
                        name: c.name,
                        code: c.code,
                      }))}
                      value={paymentGlobal.customer_id}
                      onChange={(v) =>
                        setPaymentGlobal({ ...paymentGlobal, customer_id: v })
                      }
                      placeholder="選擇客戶..."
                    />
                  ) : (
                    <CustomSelect
                      searchable
                      searchPlaceholder="搜尋廠商名稱或代號..."
                      options={providers.map((p) => ({
                        label: `[${p.code}] ${p.name}`,
                        value: p.id,
                        name: p.name,
                        code: p.code,
                      }))}
                      value={paymentGlobal.provider_id}
                      onChange={(v) =>
                        setPaymentGlobal({ ...paymentGlobal, provider_id: v })
                      }
                      placeholder="選擇廠商..."
                    />
                  )}
                </div>
                <div className="md:col-span-12 lg:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    金流備註
                  </label>
                  <input
                    type="text"
                    value={paymentGlobal.reference_notes}
                    onChange={(e) =>
                      setPaymentGlobal({
                        ...paymentGlobal,
                        reference_notes: e.target.value,
                      })
                    }
                    placeholder="自訂備註..."
                    className="w-full h-11 px-3.5 bg-white border border-slate-200/90 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    1. 輸入收付款金額
                  </h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  <div className="p-4 rounded-2xl border border-slate-200/80 bg-white shadow-2xs space-y-3">
                    <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
                      <Banknote size={18} /> 現金金額
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">
                        $
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="0"
                        value={cashAmount}
                        onChange={(e) => setCashAmount(e.target.value)}
                        className="w-full h-11 pl-8 pr-4 border border-slate-200/90 rounded-xl text-lg font-mono font-extrabold text-slate-800 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10"
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-slate-200/80 bg-white shadow-2xs space-y-3">
                    <div className="flex items-center gap-2 text-blue-700 font-bold text-sm">
                      <ArrowRightLeft size={18} /> 銀行轉帳金額
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">
                        $
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="0"
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        className="w-full h-11 pl-8 pr-4 border border-slate-200/90 rounded-xl text-lg font-mono font-extrabold text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-slate-200/80 bg-white shadow-2xs space-y-3">
                    <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                      <CreditCard size={18} /> 支票金額與資訊
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">
                        $
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="0"
                        value={checkData.amount}
                        onChange={(e) =>
                          setCheckData({ ...checkData, amount: e.target.value })
                        }
                        className="w-full h-11 pl-8 pr-4 border border-slate-200/90 rounded-xl text-lg font-mono font-extrabold text-slate-800 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                      />
                    </div>

                    {(parseFloat(checkData.amount) || 0) > 0 && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            票號 *
                          </label>
                          <input
                            type="text"
                            required
                            value={checkData.check_number}
                            onChange={(e) =>
                              setCheckData({
                                ...checkData,
                                check_number: e.target.value,
                              })
                            }
                            placeholder="支票號碼"
                            className="w-full px-2.5 py-1.5 border border-slate-200/90 rounded-lg text-xs font-bold outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            收票日 *
                          </label>
                          <input
                            type="date"
                            required
                            value={checkData.received_date}
                            onChange={(e) =>
                              setCheckData({
                                ...checkData,
                                received_date: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-200/90 rounded-lg text-xs font-bold outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            到期日 *
                          </label>
                          <input
                            type="date"
                            required
                            value={checkData.due_date}
                            onChange={(e) =>
                              setCheckData({
                                ...checkData,
                                due_date: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-200/90 rounded-lg text-xs font-bold outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            兌現日
                          </label>
                          <input
                            type="date"
                            value={checkData.cleared_date}
                            onChange={(e) =>
                              setCheckData({
                                ...checkData,
                                cleared_date: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-200/90 rounded-lg text-xs font-bold outline-none focus:border-amber-500"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            開票銀行 *
                          </label>
                          <input
                            type="text"
                            required
                            value={checkData.issuer_bank}
                            onChange={(e) =>
                              setCheckData({
                                ...checkData,
                                issuer_bank: e.target.value,
                              })
                            }
                            placeholder="例如: 玉山銀行"
                            className="w-full px-2.5 py-1.5 border border-slate-200/90 rounded-lg text-xs font-bold outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-200/70 space-y-4">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-slate-200/70 pb-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      2. 點選要沖銷的單據
                    </h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 md:gap-4 bg-white px-4 py-2 rounded-full border border-slate-200/80 shadow-2xs text-xs font-bold">
                    <div>
                      <span className="text-slate-400 mr-1.5">收付總:</span>
                      <span className="font-mono font-extrabold text-slate-900 text-sm">
                        ${formatMoney(poolSummary.totalPool)}
                      </span>
                    </div>
                    <span className="text-slate-200">|</span>
                    <div>
                      <span className="text-slate-400 mr-1.5">已分配沖銷:</span>
                      <span className="font-mono font-extrabold text-blue-600 text-sm">
                        ${formatMoney(poolSummary.totalAllocated)}
                      </span>
                    </div>
                    <span className="text-slate-200">|</span>
                    <div>
                      <span className="text-slate-400 mr-1.5">
                        剩餘沖銷金額:
                      </span>
                      <span
                        className={`font-mono font-extrabold text-sm ${
                          poolSummary.remainingPool > 0
                            ? "text-emerald-600"
                            : "text-slate-500"
                        }`}
                      >
                        ${formatMoney(poolSummary.remainingPool)}
                      </span>
                    </div>
                  </div>
                </div>

                {!paymentGlobal.customer_id && !paymentGlobal.provider_id ? (
                  <div className="p-8 text-center text-slate-400 font-bold text-sm">
                    請先於上方選擇「客戶」或「廠商」以載入未結清單據
                  </div>
                ) : unpaidNotesList.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 font-bold text-sm">
                    無單據資料
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                    {unpaidNotesList.map((note) => {
                      if (note.is_error) {
                        return null;
                      }
                      const isSelected = selectedNoteIds.includes(note.id);
                      const allocInfo = poolSummary.allocationsMap[note.id];
                      const allocated = allocInfo ? allocInfo.allocated : 0;
                      const remainUnpaid = allocInfo
                        ? allocInfo.remainUnpaid
                        : note.unpaid_amount;

                      return (
                        <div
                          key={note.id}
                          onClick={() => handleToggleSelectNote(note.id)}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                            isSelected
                              ? allocated > 0
                                ? "bg-blue-50/70 border-blue-300 shadow-2xs"
                                : "bg-amber-50/50 border-amber-300"
                              : "bg-white border-slate-200/80 hover:border-slate-300"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            {isSelected ? (
                              <CheckSquare
                                size={18}
                                className="text-blue-600 flex-shrink-0"
                              />
                            ) : (
                              <Square
                                size={18}
                                className="text-slate-300 flex-shrink-0"
                              />
                            )}
                            {isSelected && allocInfo && (
                              <span className="px-2.5 py-0.5 bg-blue-600 text-white font-mono text-[11px] font-bold rounded-full">
                                #{allocInfo.orderIndex}
                              </span>
                            )}
                            <div>
                              <div className="text-sm font-extrabold text-slate-900 font-mono">
                                {note.display_number}
                              </div>
                              <div className="text-[11px] font-semibold text-slate-400">
                                單據日期: {note.display_date} | 單據總額: $
                                {formatMoney(note.grand_total)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 md:gap-6 text-right">
                            <div>
                              <div className="text-[10px] font-bold text-slate-400">
                                原未結清欠款
                              </div>
                              <div className="font-mono font-bold text-slate-700 text-sm">
                                ${formatMoney(note.unpaid_amount)}
                              </div>
                            </div>

                            {isSelected && (
                              <>
                                <div>
                                  <div className="text-[10px] font-bold text-blue-600">
                                    本次沖銷扣除
                                  </div>
                                  <div className="font-mono font-extrabold text-blue-600 text-sm">
                                    -${formatMoney(allocated)}
                                  </div>
                                </div>
                                <div className="min-w-[110px]">
                                  <div className="text-[10px] font-bold text-slate-400">
                                    沖銷後剩餘欠款
                                  </div>
                                  <div
                                    className={`font-mono font-extrabold text-sm ${
                                      remainUnpaid === 0
                                        ? "text-emerald-600"
                                        : "text-amber-600"
                                    }`}
                                  >
                                    ${formatMoney(remainUnpaid)}{" "}
                                    <span className="text-[10px] font-sans">
                                      (
                                      {allocated === 0
                                        ? "無剩餘沖銷金額"
                                        : remainUnpaid === 0
                                          ? "結清"
                                          : "仍欠款"}
                                      )
                                    </span>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-2 flex flex-col sm:flex-row justify-between items-center gap-4">
                <div className="text-xs font-bold text-slate-500">
                  現金: ${formatMoney(poolSummary.cAmt)} | 轉帳: $
                  {formatMoney(poolSummary.tAmt)} | 支票: $
                  {formatMoney(poolSummary.chkAmt)}
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsPaymentModalOpen(false)}
                    className="px-5 py-2.5 text-slate-600 bg-slate-100/90 hover:bg-slate-200/80 text-xs md:text-sm font-bold rounded-full transition-colors"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-7 py-2.5 text-white bg-blue-600 hover:bg-blue-700 text-xs md:text-sm font-bold rounded-full shadow-2xs transition-all active:scale-95"
                  >
                    確認建立金流與沖銷
                  </button>
                </div>
              </div>
            </form>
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
  );
}
