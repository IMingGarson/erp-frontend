import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  Calendar,
  CheckSquare,
  Square,
  Plus,
  Trash2,
  ArrowLeft,
  Loader2,
  ExternalLink,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  Printer,
  Eye,
  CheckCircle2,
} from "lucide-react";
import CustomDialog from "./components/customDialog";
import { fetchWithAuth } from "./utils/fetchWithAuth";

const PAGE_SIZE = 10;

const formatQty = (val) => {
  if (val === null || val === undefined || val === "") return "0";
  const num = parseFloat(val);
  return isNaN(num) ? "0" : parseFloat(num.toFixed(4)).toString();
};

const extractArray = (json) => {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.data)) return json.data;
  if (json && Array.isArray(json.results)) return json.results;
  return [];
};

const getDaysAgoStr = (days) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).toString().padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const collectRelatedOrders = (rootPo) => {
  const list = [];
  const queue = [rootPo];
  const visited = new Set();

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || current.id == null || visited.has(current.id)) continue;
    visited.add(current.id);
    list.push(current);

    const children = Array.isArray(current.children_orders)
      ? current.children_orders
      : Array.isArray(current.children)
        ? current.children
        : [];
    children.forEach((child) => queue.push(child));
  }

  return list;
};

const buildMergedRawFormOrder = (group, ordersById, detailsById) => {
  const members = group?.members || [];
  const firstMember = members[0] || {};
  const firstPo =
    detailsById[firstMember.production_order] ||
    ordersById[firstMember.production_order] ||
    {};

  const rawMap = new Map();
  let totalTargetQty = 0;

  members.forEach((m) => {
    const poId = m.production_order;
    const basePo = ordersById[poId] || {};
    const detailPo = detailsById[poId] || basePo;

    const memberQty =
      parseFloat(
        detailPo.target_qty ?? basePo.target_qty ?? m.target_qty ?? 0,
      ) || 0;
    totalTargetQty += memberQty;

    const allOrdersToScan = collectRelatedOrders(detailPo);

    allOrdersToScan.forEach((poNode) => {
      const materialsInfo = Array.isArray(poNode.materials_info)
        ? poNode.materials_info
        : [];

      materialsInfo.forEach((mat) => {
        if (!mat || String(mat.type || "").toUpperCase() !== "RAW") return;
        const code = String(mat.code || "-").trim();
        const name = String(mat.materialName || mat.name || "").trim();
        const unit = String(mat.unit || "kg").trim();
        const key = `${code}__${name}`;

        if (!rawMap.has(key)) {
          rawMap.set(key, {
            code,
            materialName: name,
            unit,
            requiredQty: 0,
            remark: mat.remark || "",
            type: "RAW",
            batchMap: new Map(),
          });
        }

        const entry = rawMap.get(key);
        const reqQty = parseFloat(mat.requiredQty) || 0;
        entry.requiredQty += reqQty;

        const batches = Array.isArray(mat.batches) ? mat.batches : [];
        const usedBatches = batches.filter((b) => {
          const usedVal = parseFloat(b?.used);
          return !isNaN(usedVal) && usedVal > 0;
        });

        if (usedBatches.length > 0) {
          usedBatches.forEach((b) => {
            const bNum = String(b.batch_number || code).trim();
            const usedVal = parseFloat(b.used) || 0;
            entry.batchMap.set(bNum, (entry.batchMap.get(bNum) || 0) + usedVal);
          });
        } else if (reqQty > 0) {
          entry.batchMap.set(code, (entry.batchMap.get(code) || 0) + reqQty);
        }
      });
    });
  });

  const groupedRawMaterials = Array.from(rawMap.values())
    .sort((a, b) => b.requiredQty - a.requiredQty)
    .map((item) => {
      const batchRows = Array.from(item.batchMap.entries()).map(
        ([batchNumber, usedQty]) => ({
          batchNumber,
          usedQty,
        }),
      );
      return {
        code: item.code,
        materialName: item.materialName,
        requiredQty: item.requiredQty,
        input_bags: "",
        empty_bags: "",
        unit: item.unit,
        remark: item.remark,
        type: "RAW",
        batchRows,
      };
    });

  let vInfo = {};
  try {
    vInfo =
      typeof firstPo.vendor_info === "string"
        ? JSON.parse(firstPo.vendor_info)
        : firstPo.vendor_info || {};
  } catch (e) {
    vInfo = {};
  }

  const orderNumbers = members.map((m) => m.order_number).filter(Boolean);

  return {
    groupId: group?.id,
    created_at: firstPo.created_at || new Date().toISOString(),
    order_number:
      orderNumbers.length > 0 ? orderNumbers.join("、") : `MERGE-${group?.id}`,
    product_name: firstMember.product_name || firstPo.product_name || "",
    product_profile: firstPo.product_profile || {
      code: "-",
      name: firstMember.product_name || "",
      spec: "-",
      unit: "KG",
    },
    target_qty: totalTargetQty,
    vendor_info: {
      ...vInfo,
      name: vInfo.name || "廠內備庫",
    },
    creator_name: firstPo.creator_name || "系統產出",
    groupedRawMaterials,
  };
};

const MergedProductionFormTemplate = ({ order }) => {
  if (!order) return null;

  const orderDateStr = new Date(order.created_at).toLocaleDateString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const groupedRawMaterials = order.groupedRawMaterials || [];
  const totalRenderedRows = groupedRawMaterials.reduce(
    (sum, item) => sum + Math.max(1, (item.batchRows || []).length),
    0,
  );

  const vInfo = order.vendor_info || {};
  const rawShippingDate = vInfo.shipping_date
    ? vInfo.shipping_date.replace(/-/g, "/")
    : "";
  const displayShippingDate = `${rawShippingDate} ${vInfo.notes || ""}`.trim();
  const customerName = vInfo.name || "廠內備庫";
  const displayQty = formatQty(order.target_qty);
  const displayUnit = order.product_profile?.unit || "KG";

  return (
    <div className="bg-white font-sans text-black relative p-4 print:p-0">
      <div className="flex justify-between items-start mb-2 text-[14px] pt-1">
        <div className="w-1/3 text-[12px] leading-tight">
          <div>
            第 1 頁,共 1 頁 製表日期 :{" "}
            <span className="font-mono">{orderDateStr}</span>
          </div>
          <div className="mt-1">
            單據日期 : <span className="font-mono">{orderDateStr}</span>
          </div>
          <div className="mt-1">
            產品編號 :{" "}
            <span className="font-mono">
              {order.product_profile?.code || "-"}
            </span>
          </div>
          <div className="mt-1 text-[14px] font-bold whitespace-nowrap">
            產品名稱 : {order.product_profile?.name || order.product_name}
          </div>
          <div className="mt-1">
            產品規格 : {order.product_profile?.spec || "-"}
          </div>
          <div className="mt-1 italic underline">生產注意 : </div>
        </div>

        <div className="w-1/3 text-center">
          <h1 className="text-2xl font-black tracking-widest">
            基香食品有限公司
          </h1>
          <h2 className="text-xl font-bold tracking-widest mt-1 border-b-2 border-black inline-block pb-1 px-4">
            生產流程單
          </h2>
          <div className="mt-2 text-[14px] text-left pl-8">
            單據編號 :{" "}
            <span className="font-mono font-bold text-base">
              {order.order_number}
            </span>
          </div>
          <div className="mt-1 text-[14px] text-left pl-8 flex items-baseline gap-2">
            <span>製令數量 : </span>
            <span className="font-mono font-bold text-xl">{displayQty}</span>
            <span className="font-bold">{displayUnit}</span>
          </div>
        </div>

        <div className="w-1/3 flex flex-col items-end text-[12px] leading-relaxed">
          <div className="text-right w-full">版次: 04</div>
          <div className="mt-2 w-full flex flex-col gap-2 text-left">
            <div className="flex items-baseline gap-2">
              <span className="whitespace-nowrap">交貨日期:</span>
              <span className="flex-1 border-b border-black text-left font-mono font-bold text-black">
                {displayShippingDate}
              </span>
            </div>
            <div className="flex items-baseline gap-2 text-[14px] font-bold">
              <span className="whitespace-nowrap">訂單客戶:</span>
              <span className="flex-1 border-b border-black text-left">
                {customerName}
              </span>
            </div>
          </div>
        </div>
      </div>

      <table className="w-full text-[12px] border-collapse border-2 border-black mb-2">
        <thead>
          <tr className="border-b-2 border-black bg-gray-50/50">
            <th className="border border-black py-0.5 px-1 w-8 text-center">
              序
            </th>
            <th className="border border-black py-0.5 px-1 w-20 text-center">
              原料編號
            </th>
            <th className="border border-black py-0.5 px-2 text-left">
              原料名稱
            </th>
            <th className="border border-black py-0.5 px-1 w-16 text-center">
              投入包數
            </th>
            <th className="border border-black py-0.5 px-1 w-16 text-center">
              空袋數量
            </th>
            <th className="border border-black py-0.5 px-1 w-24 text-center">
              配方用量(kg)
            </th>
            <th className="border border-black py-0.5 px-1 w-10 text-center">
              生產
            </th>
            <th className="border border-black py-0.5 px-1 w-10 text-center">
              領料
            </th>
            <th className="border border-black py-0.5 px-2 w-44 text-center">
              原料批號
            </th>
          </tr>
        </thead>
        <tbody>
          {groupedRawMaterials.length > 0 ? (
            groupedRawMaterials.map((mat, matIdx) => {
              const batchRows =
                Array.isArray(mat.batchRows) && mat.batchRows.length > 0
                  ? mat.batchRows
                  : [{ batchNumber: "-", usedQty: null }];
              const spanCount = batchRows.length;

              return batchRows.map((bRow, bIdx) => (
                <tr
                  key={`${mat.code}-${mat.materialName}-${bRow.batchNumber}-${bIdx}`}
                  className="border-b border-black h-7 hover:bg-slate-50 transition-colors"
                >
                  {bIdx === 0 && (
                    <>
                      <td
                        rowSpan={spanCount}
                        className="border border-black text-center align-middle"
                      >
                        {matIdx + 1}
                      </td>
                      <td
                        rowSpan={spanCount}
                        className="border border-black text-center text-[10px] text-gray-700 font-mono tracking-tighter align-middle"
                      >
                        {mat.code}
                      </td>
                      <td
                        rowSpan={spanCount}
                        className="border border-black text-left px-2 align-middle"
                      >
                        <span className="truncate max-w-[200px]">
                          {mat.materialName}
                          {mat.remark && mat.remark.length > 0 && (
                            <span className="px-2 font-mono text-[12px]">
                              ({mat.remark})
                            </span>
                          )}
                        </span>
                      </td>
                      <td
                        rowSpan={spanCount}
                        className="border border-black text-right px-2 font-mono font-bold text-[13px] align-middle"
                      >
                        {mat.input_bags}
                      </td>
                      <td
                        rowSpan={spanCount}
                        className="border border-black text-right px-2 font-mono font-bold text-[13px] align-middle"
                      >
                        {mat.empty_bags}
                      </td>
                      <td
                        rowSpan={spanCount}
                        className="border border-black text-right px-2 font-mono font-bold text-[13px] text-black align-middle"
                      >
                        {formatQty(mat.requiredQty)}
                      </td>
                      <td
                        rowSpan={spanCount}
                        className="border border-black align-middle"
                      ></td>
                      <td
                        rowSpan={spanCount}
                        className="border border-black align-middle"
                      ></td>
                    </>
                  )}
                  <td className="border border-black text-left px-2 font-mono font-bold text-[11px] tracking-wider text-black whitespace-nowrap">
                    {bRow.usedQty !== null && bRow.usedQty !== undefined ? (
                      <>
                        <span>{bRow.batchNumber}</span>
                        {" 使用 "}
                        <span>{formatQty(bRow.usedQty)}</span>
                        {" 公斤"}
                      </>
                    ) : (
                      bRow.batchNumber
                    )}
                  </td>
                </tr>
              ));
            })
          ) : (
            <tr className="border-b border-black text-center h-7">
              <td colSpan="9" className="text-gray-400">
                無原物料紀錄
              </td>
            </tr>
          )}
          {Array.from({
            length: Math.max(0, 10 - totalRenderedRows),
          }).map((_, i) => (
            <tr key={`empty-${i}`} className="border-b border-black h-7">
              <td className="border border-black"></td>
              <td className="border border-black"></td>
              <td className="border border-black"></td>
              <td className="border border-black"></td>
              <td className="border border-black"></td>
              <td className="border border-black"></td>
              <td className="border border-black"></td>
              <td className="border border-black"></td>
              <td className="border border-black"></td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="text-[12px] mt-1 space-y-1">
        <div className="flex items-baseline gap-6 font-bold border-b border-dotted border-gray-400 pb-1">
          <div>
            調煮時間:{" "}
            <span className="w-16 inline-block border-b border-black text-center">
              ~
            </span>
          </div>
          <div>
            溫度:{" "}
            <span className="w-16 inline-block border-b border-black"> </span>{" "}
            °C
          </div>
          <div>
            合計:{" "}
            <span className="font-mono text-[14px] underline px-2">
              {displayQty}
            </span>
            {displayUnit}
          </div>
          <div>
            覆秤:{" "}
            <span className="w-20 inline-block border-b border-black"> </span>{" "}
            kg
          </div>
          <div>
            袋重:{" "}
            <span className="w-20 inline-block border-b border-black"> </span>{" "}
            kg
          </div>
        </div>

        <div className="text-[10px] text-gray-800 leading-tight py-0.5">
          備註: 1. *添*記號之原料，秤量前請驗算用量是否合於法規用量。 2.
          *過*記號之原料為含過敏原之原料，請區隔。
        </div>

        <div className="flex items-center gap-2 border border-black p-1">
          <span className="font-bold underline text-[11px]">
            生產前後濾網使用正確無破損
          </span>
          <span className="ml-4 flex items-center border border-black px-1 border-dashed">
            生產前
            <span className="ml-1 w-3 h-3 border border-black inline-block"></span>
          </span>
          <span className="flex items-center border border-black px-1 border-dashed">
            生產後使用人員
            <span className="ml-1 w-3 h-3 border border-black inline-block"></span>
          </span>
          <span className="flex items-center border border-black px-1 border-dashed">
            確認人員
            <span className="ml-1 w-3 h-3 border border-black inline-block"></span>
          </span>
          <span className="flex items-center border border-black px-1 border-dashed">
            查核人員
            <span className="ml-1 w-3 h-3 border border-black inline-block"></span>
          </span>
          <div className="ml-auto text-[9px] leading-tight text-gray-700">
            1.產品投入前清點包數填寫數量，生產後確認空袋記錄數量。
            <br />
            2.配料人員秤料時確認原料數量正確標註於配料欄.合格為V，不合格為X。
            <br />
            3.生產人員投料時確認原料數量正確標註於投料欄.合格為V，不合格為X。
            <br />
          </div>
        </div>

        <div className="flex justify-between items-end mt-3 px-4 font-bold text-[14px]">
          <div>
            主 管：
            <span className="w-24 inline-block border-b border-black"> </span>
          </div>
          <div>
            生 產：
            <span className="w-24 inline-block border-b border-black"> </span>
          </div>
          <div className="flex flex-col items-center">
            <div className="mb-3">
              審 核：
              <span className="w-24 inline-block border-b border-black"> </span>
            </div>
            <div>
              領 料：
              <span className="w-24 inline-block border-b border-black"> </span>
            </div>
          </div>
          <div className="flex flex-col items-center">
            <div className="mb-3 text-[12px] font-normal">
              經 辦：
              <span className="font-bold text-[14px] ml-2">
                {order.creator_name || "系統產出"}
              </span>
            </div>
            <div>
              組 合：
              <span className="w-24 inline-block border-b border-black"> </span>
            </div>
          </div>
          <div className="text-[10px] font-normal self-end">表號: C-56</div>
        </div>
      </div>
    </div>
  );
};

const FilterableProductOrderSelect = ({
  value,
  onChange,
  options,
  placeholder = "搜尋成品名稱或生產單號...",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.key === value) || null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const kw = query.trim().toLowerCase();
    if (!kw) return options;
    return options.filter((opt) => {
      const nameHit = String(opt.productName || "")
        .toLowerCase()
        .includes(kw);
      const codeHit = String(opt.productCode || "")
        .toLowerCase()
        .includes(kw);
      const orderHit = (opt.orderNumbers || []).some((num) =>
        String(num).toLowerCase().includes(kw),
      );
      return nameHit || codeHit || orderHit;
    });
  }, [options, query]);

  return (
    <div className="relative w-full" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full h-11 px-4 rounded-2xl border border-slate-200/90 bg-white text-sm font-semibold text-slate-800 flex items-center justify-between gap-2 outline-none focus:border-[#007AFF] focus:ring-4 focus:ring-[#007AFF]/12 transition-all cursor-pointer"
      >
        <span className="truncate text-left">
          {selectedOption
            ? `${selectedOption.productCode ? `[${selectedOption.productCode}] ` : ""}${selectedOption.productName}`
            : "全部成品（可搜名稱／單號）"}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {value && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
                setQuery("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.stopPropagation();
                  onChange("");
                  setQuery("");
                }
              }}
              className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="清除成品篩選"
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown
            size={16}
            className={`text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {isOpen && (
        <div className="absolute z-40 mt-1.5 w-full bg-white/95 backdrop-blur-xl rounded-2xl border border-slate-200/90 shadow-[0_16px_36px_-10px_rgba(15,23,42,0.16)] overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 bg-white text-xs font-medium outline-none focus:border-[#007AFF]"
              />
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setIsOpen(false);
              }}
              className={`w-full px-3.5 py-2.5 text-left text-xs font-bold transition-colors ${
                !value
                  ? "bg-sky-50 text-[#007AFF]"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              全部成品
            </button>

            {filteredOptions.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-xs text-slate-400 font-semibold">
                查無符合的成品或生產單號
              </div>
            ) : (
              filteredOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    onChange(opt.key);
                    setIsOpen(false);
                  }}
                  className={`w-full px-3.5 py-2.5 text-left transition-colors flex flex-col gap-0.5 ${
                    value === opt.key
                      ? "bg-sky-50 text-[#007AFF]"
                      : "hover:bg-slate-50 text-slate-800"
                  }`}
                >
                  <div className="text-xs font-extrabold truncate">
                    {opt.productCode ? `[${opt.productCode}] ` : ""}
                    {opt.productName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">
                    單號：{(opt.orderNumbers || []).slice(0, 4).join("、")}
                    {(opt.orderNumbers || []).length > 4 ? " ..." : ""}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default function ProductionOrderMergePage() {
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [customerKeyword, setCustomerKeyword] = useState("");
  const [selectedProductKey, setSelectedProductKey] = useState("");
  const [onlyUnmerged, setOnlyUnmerged] = useState(false);
  const [startDate, setStartDate] = useState(getDaysAgoStr(30));
  const [endDate, setEndDate] = useState(getDaysAgoStr(0));

  const [currentPage, setCurrentPage] = useState(1);

  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [addMemberModal, setAddMemberModal] = useState({
    isOpen: false,
    group: null,
    candidateIds: [],
    candidates: [],
  });

  const [detailsById, setDetailsById] = useState({});
  const [previewOrder, setPreviewOrder] = useState(null);
  const [loadingSheetGroupId, setLoadingSheetGroupId] = useState(null);
  const [completingGroupId, setCompletingGroupId] = useState(null);
  const [printOrder, setPrintOrder] = useState(null);

  const [dialog, setDialog] = useState({
    isOpen: false,
    type: "alert",
    status: "info",
    title: "",
    message: "",
    onConfirm: null,
  });

  const closeDialog = () => setDialog((prev) => ({ ...prev, isOpen: false }));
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

  const fetchAll = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ is_root: "true" });
      if (startDate) params.append("start_date", startDate);
      if (endDate) params.append("end_date", endDate);

      const [poRes, grpRes] = await Promise.all([
        fetchWithAuth(`/api/production_orders?${params.toString()}`),
        fetchWithAuth("/api/production_order_merge_groups"),
      ]);

      if (poRes.ok) {
        const list = extractArray(await poRes.json()).filter((po) => {
          const t = (
            po.product_profile?.type ||
            po.product_type ||
            ""
          ).toUpperCase();
          return t === "PRODUCT";
        });
        setOrders(list);
      }

      if (grpRes.ok) {
        setGroups(extractArray(await grpRes.json()));
      }
    } catch (err) {
      showAlert("載入失敗", err.message || "無法取得合併生產單資料", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [startDate, endDate]);

  const ordersById = useMemo(() => {
    const map = {};
    orders.forEach((o) => {
      map[o.id] = o;
    });
    return map;
  }, [orders]);

  const mergedOrderIdSet = useMemo(() => {
    const set = new Set();
    groups.forEach((grp) => {
      if (grp.is_active === false) return;
      (grp.members || []).forEach((m) => {
        if (m.is_active === false) return;
        if (m.production_order !== undefined && m.production_order !== null) {
          set.add(Number(m.production_order));
        }
      });
    });
    return set;
  }, [groups]);

  const isOrderAlreadyMerged = (po) =>
    Boolean(po.merge_group_id) || mergedOrderIdSet.has(Number(po.id));

  const productOptions = useMemo(() => {
    const map = new Map();
    orders.forEach((po) => {
      const pid = String(po.product_id || po.product_profile?.id || "");
      if (!pid) return;
      if (!map.has(pid)) {
        map.set(pid, {
          key: pid,
          productName:
            po.product_profile?.name || po.product_name || "未命名成品",
          productCode: po.product_profile?.code || "",
          orderNumbers: [],
        });
      }
      if (po.order_number) {
        map.get(pid).orderNumbers.push(po.order_number);
      }
    });
    return Array.from(map.values());
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const kw = customerKeyword.trim().toLowerCase();
    return orders.filter((po) => {
      const pid = String(po.product_id || po.product_profile?.id || "");
      if (selectedProductKey && pid !== String(selectedProductKey)) {
        return false;
      }
      if (onlyUnmerged && isOrderAlreadyMerged(po)) {
        return false;
      }
      if (!kw) return true;
      const vendorName = String(po.vendor_info?.name || "").toLowerCase();
      const vendorCode = String(po.vendor_info?.code || "").toLowerCase();
      return vendorName.includes(kw) || vendorCode.includes(kw);
    });
  }, [
    orders,
    selectedProductKey,
    onlyUnmerged,
    customerKeyword,
    mergedOrderIdSet,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [customerKeyword, selectedProductKey, onlyUnmerged, startDate, endDate]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedOrders = useMemo(() => {
    const startIdx = (safeCurrentPage - 1) * PAGE_SIZE;
    return filteredOrders.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredOrders, safeCurrentPage]);

  const lockedProductId = useMemo(() => {
    if (selectedOrderIds.length === 0) return null;
    const first = orders.find((o) => o.id === selectedOrderIds[0]);
    return first ? String(first.product_id || first.product_profile?.id) : null;
  }, [selectedOrderIds, orders]);

  const selectedOrders = useMemo(
    () => orders.filter((o) => selectedOrderIds.includes(o.id)),
    [orders, selectedOrderIds],
  );

  const totalSelectedQty = useMemo(
    () =>
      selectedOrders.reduce(
        (sum, o) => sum + (parseFloat(o.target_qty) || 0),
        0,
      ),
    [selectedOrders],
  );

  const isGroupCompleted = (group) => {
    const members = (group?.members || []).filter((m) => m.is_active !== false);
    if (members.length === 0) return false;
    return members.every((m) => {
      const po = ordersById[m.production_order];
      if (po && typeof po.is_completed === "boolean") {
        return po.is_completed === true;
      }
      return m.is_completed === true;
    });
  };

  const toggleSelectOrder = (po) => {
    if (isOrderAlreadyMerged(po)) return;
    const pid = String(po.product_id || po.product_profile?.id);
    if (selectedOrderIds.includes(po.id)) {
      setSelectedOrderIds((prev) => prev.filter((id) => id !== po.id));
      return;
    }
    if (lockedProductId && lockedProductId !== pid) {
      showAlert("物料不一致", "請選取相同物料的生產單。", "warning");
      return;
    }
    setSelectedOrderIds((prev) => [...prev, po.id]);
  };

  const handleMergeSubmit = async () => {
    if (selectedOrderIds.length < 2) {
      return showAlert(
        "提示",
        "請選取相同物料的生產單（至少 2 張）。",
        "warning",
      );
    }
    setSubmitting(true);
    try {
      const res = await fetchWithAuth("/api/production_orders/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ production_order_ids: selectedOrderIds }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.detail || "合併生產單失敗");
      }
      setSelectedOrderIds([]);
      showAlert("完成", "已建立合併生產單。", "success");
      await fetchAll();
    } catch (err) {
      showAlert("合併生產單失敗", err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveMember = (orderId, po) => {
    showConfirm(
      "移除成員",
      `確定要將生產單 ${po.order_number} 自合併生產單 #${orderId} 移除嗎？`,
      async () => {
        closeDialog();
        try {
          const res = await fetchWithAuth(
            `/api/production_order_merge_groups/${orderId}/remove_member`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                production_order_id: po.production_order,
              }),
            },
          );
          if (!res.ok) throw new Error("移除成員失敗");
          await fetchAll();
        } catch (err) {
          showAlert("錯誤", err.message, "error");
        }
      },
    );
  };

  const handleDissolveGroup = (orderId) => {
    showConfirm("移除合併生產單", "確定要移除合併生產單嗎？", async () => {
      closeDialog();
      try {
        const res = await fetchWithAuth(
          `/api/production_order_merge_groups/${orderId}`,
          { method: "DELETE" },
        );
        if (!res.ok) throw new Error("移除合併生產單失敗");
        await fetchAll();
      } catch (err) {
        showAlert("錯誤", err.message, "error");
      }
    });
  };

  const handleCompleteMergedGroup = (group) => {
    const members = (group?.members || []).filter((m) => m.is_active !== false);
    if (members.length === 0) return;

    showConfirm(
      "製作完畢",
      `確定要將合併生產單 #${group.id} 內所有生產單標記為「製作完畢」嗎？`,
      async () => {
        closeDialog();
        setCompletingGroupId(group.id);
        try {
          const completedDate = getDaysAgoStr(0);
          const responses = await Promise.all(
            members.map((m) =>
              fetchWithAuth(`/api/production_orders/${m.production_order}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  is_completed: true,
                  completed_date: completedDate,
                }),
              }),
            ),
          );

          const failed = responses.find((r) => !r.ok);
          if (failed) {
            const errJson = await failed.json().catch(() => ({}));
            throw new Error(
              errJson.error || errJson.detail || "更新製作完畢狀態失敗",
            );
          }

          const memberIdSet = new Set(
            members.map((m) => Number(m.production_order)),
          );
          setOrders((prev) =>
            prev.map((po) =>
              memberIdSet.has(Number(po.id))
                ? { ...po, is_completed: true, completed_date: completedDate }
                : po,
            ),
          );
          setGroups((prev) =>
            prev.map((g) =>
              g.id === group.id
                ? {
                    ...g,
                    members: (g.members || []).map((m) => ({
                      ...m,
                      is_completed: true,
                      completed_date: completedDate,
                    })),
                  }
                : g,
            ),
          );

          showAlert("完成", "已更新所有合併生產單為製作完畢。", "success");
        } catch (err) {
          showAlert("錯誤", err.message, "error");
        } finally {
          setCompletingGroupId(null);
        }
      },
    );
  };

  const openAddMemberModal = (group) => {
    const memberProdIds = new Set(
      (group.members || []).map((m) => String(m.product_id)),
    );
    const existingOrderIds = new Set(
      (group.members || []).map((m) => m.production_order),
    );
    const candidates = orders.filter((o) => {
      const pid = String(o.product_id || o.product_profile?.id);
      return (
        !existingOrderIds.has(o.id) &&
        !isOrderAlreadyMerged(o) &&
        (memberProdIds.size === 0 || memberProdIds.has(pid))
      );
    });
    setAddMemberModal({
      isOpen: true,
      group,
      candidateIds: [],
      candidates,
    });
  };

  const handleConfirmAddMembers = async () => {
    if (!addMemberModal.group || addMemberModal.candidateIds.length === 0) {
      return showAlert("提示", "請至少勾選一張要加入的生產單。", "warning");
    }
    try {
      const res = await fetchWithAuth(
        `/api/production_order_merge_groups/${addMemberModal.group.id}/add_members`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            production_order_ids: addMemberModal.candidateIds,
          }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.detail || "加入成員失敗");
      }
      setAddMemberModal({ isOpen: false, group: null, candidateIds: [] });
      await fetchAll();
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    }
  };

  const loadGroupRawForm = async (group) => {
    setLoadingSheetGroupId(group.id);
    try {
      const memberIds = (group.members || [])
        .map((m) => m.production_order)
        .filter((id) => id !== undefined && id !== null);

      const missingIds = memberIds.filter((id) => !detailsById[id]);
      const nextDetails = { ...detailsById };

      if (missingIds.length > 0) {
        const responses = await Promise.all(
          missingIds.map((id) => fetchWithAuth(`/api/production_orders/${id}`)),
        );
        const payloads = await Promise.all(
          responses.map((r) => (r.ok ? r.json() : Promise.resolve(null))),
        );
        payloads.forEach((json, idx) => {
          if (json) {
            nextDetails[missingIds[idx]] = json.data || json;
          }
        });
        setDetailsById(nextDetails);
      }

      return buildMergedRawFormOrder(group, ordersById, nextDetails);
    } finally {
      setLoadingSheetGroupId(null);
    }
  };

  const handleOpenRawFormPreview = async (group) => {
    try {
      const sheetOrder = await loadGroupRawForm(group);
      setPreviewOrder(sheetOrder);
    } catch (err) {
      showAlert("錯誤", err.message || "載入合併生產單表單失敗", "error");
    }
  };

  const handlePrintRawForm = (sheetOrder) => {
    if (!sheetOrder) return;
    setPrintOrder(sheetOrder);
    setTimeout(() => {
      const originalTitle = document.title;
      document.title = `Merged_Production_Form_#${sheetOrder.groupId}`;
      window.print();
      document.title = originalTitle;
    }, 150);
  };

  return (
    <>
      <div className="print:hidden p-4 md:p-6 lg:p-8 max-w-7xl mx-auto bg-[#F5F7FA] min-h-screen font-sans text-slate-800 space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => navigate("/production")}
            className="self-start inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <ArrowLeft size={14} /> 返回生產單管理
          </button>
          <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            合併生產單
          </h2>
        </div>

        {/* Filter Bar */}
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl border border-slate-200/75 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)] p-4 md:p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3 items-center">
            <div className="xl:col-span-3 relative min-w-0">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={customerKeyword}
                onChange={(e) => setCustomerKeyword(e.target.value)}
                placeholder="搜尋客戶名稱或代號..."
                className="w-full h-11 pl-9 pr-3.5 rounded-2xl border border-slate-200/90 bg-white text-sm font-medium outline-none focus:border-[#007AFF] focus:ring-4 focus:ring-[#007AFF]/12 transition-all"
              />
            </div>

            <div className="xl:col-span-4 min-w-0">
              <FilterableProductOrderSelect
                value={selectedProductKey}
                onChange={setSelectedProductKey}
                options={productOptions}
              />
            </div>

            <div className="sm:col-span-2 xl:col-span-5 flex items-center gap-2 bg-slate-50/90 border border-slate-200/80 rounded-2xl px-3 h-11 min-w-0 overflow-hidden">
              <Calendar size={15} className="text-slate-400 shrink-0" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-xs md:text-sm font-bold text-slate-700 outline-none min-w-0 flex-1"
              />
              <span className="text-slate-300 font-bold shrink-0">~</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent text-xs md:text-sm font-bold text-slate-700 outline-none min-w-0 flex-1"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label className="inline-flex items-center gap-2 text-xs md:text-sm font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyUnmerged}
                onChange={(e) => setOnlyUnmerged(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#007AFF] focus:ring-[#007AFF]"
              />
              <span>只顯示尚未合併生產單</span>
            </label>
          </div>
        </div>

        {/* Main Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Candidate Pool */}
          <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/75 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)] overflow-hidden min-w-0">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-slate-900">
                可合併成品生產單（{filteredOrders.length} 筆）
              </span>
              {lockedProductId && (
                <span className="px-3 py-1 rounded-full bg-sky-50 text-[#007AFF] text-xs font-bold ring-1 ring-sky-200/80">
                  已鎖定成品
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px] text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/70 text-[11px] uppercase tracking-wider text-slate-400 font-bold whitespace-nowrap">
                    <th className="py-3 px-3.5 w-14 text-center">選取</th>
                    <th className="py-3 px-3.5">生產單號</th>
                    <th className="py-3 px-3.5">成品名稱</th>
                    <th className="py-3 px-3.5">客戶</th>
                    <th className="py-3 px-3.5 text-right">預計產量</th>
                    <th className="py-3 px-3.5 text-center w-28">合併狀態</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td
                        colSpan="6"
                        className="py-14 text-center text-slate-400 font-bold"
                      >
                        <Loader2
                          size={18}
                          className="animate-spin inline-block mr-2"
                        />
                        載入中...
                      </td>
                    </tr>
                  ) : paginatedOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan="6"
                        className="py-14 text-center text-slate-400 font-bold"
                      >
                        查無符合條件的成品生產單
                      </td>
                    </tr>
                  ) : (
                    paginatedOrders.map((po) => {
                      const pid = String(
                        po.product_id || po.product_profile?.id,
                      );
                      const alreadyMerged = isOrderAlreadyMerged(po);
                      const isSelected = selectedOrderIds.includes(po.id);
                      const isDisabled =
                        alreadyMerged ||
                        (!isSelected &&
                          lockedProductId &&
                          lockedProductId !== pid);

                      return (
                        <tr
                          key={po.id}
                          onClick={() => !isDisabled && toggleSelectOrder(po)}
                          className={`transition-colors ${
                            isDisabled
                              ? "opacity-45 cursor-not-allowed bg-slate-50/70"
                              : isSelected
                                ? "bg-sky-50/70 cursor-pointer"
                                : "hover:bg-slate-50/90 cursor-pointer"
                          }`}
                        >
                          <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                            {alreadyMerged ? (
                              <Square
                                size={18}
                                className="text-slate-200 inline-block"
                              />
                            ) : isSelected ? (
                              <CheckSquare
                                size={18}
                                className="text-[#007AFF] inline-block"
                              />
                            ) : (
                              <Square
                                size={18}
                                className="text-slate-300 inline-block"
                              />
                            )}
                          </td>
                          <td className="py-3.5 px-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {po.order_number}
                          </td>
                          <td className="py-3.5 px-3.5 font-bold text-slate-800">
                            {po.product_profile?.name || po.product_name}
                          </td>
                          <td className="py-3.5 px-3.5 text-slate-600">
                            {po.vendor_info?.name || "-"}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            {formatQty(po.target_qty)} KG
                          </td>
                          <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                            {alreadyMerged ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-[#007AFF] ring-1 ring-sky-200/80">
                                已合併
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {filteredOrders.length > 0 && (
              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-slate-500">
                  第 {safeCurrentPage} / {totalPages} 頁（每頁 {PAGE_SIZE} 筆）
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft size={14} /> 上一頁
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
                    (pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        className={`w-8 h-8 rounded-xl font-mono font-bold transition-colors cursor-pointer ${
                          pageNum === safeCurrentPage
                            ? "bg-[#007AFF] text-white shadow-xs"
                            : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {pageNum}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                  >
                    下一頁 <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Selection Tray */}
          <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200/75 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)] p-5 space-y-4 lg:sticky lg:top-6 min-w-0">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                待合併清單（{selectedOrders.length} 張）
              </h3>
              {selectedOrderIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedOrderIds([])}
                  className="text-xs font-bold text-slate-400 hover:text-[#FF3B30] cursor-pointer"
                >
                  清空
                </button>
              )}
            </div>

            {selectedOrders.length === 0 ? (
              <div className="py-10 text-center text-xs font-semibold text-slate-400">
                請選取相同物料的生產單
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {selectedOrders.map((po) => (
                  <div
                    key={po.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-extrabold text-slate-900">
                        {po.order_number}
                      </div>
                      <div className="text-slate-500 truncate">
                        {po.product_profile?.name || po.product_name}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-[#007AFF] shrink-0 ml-2 whitespace-nowrap">
                      {formatQty(po.target_qty)} KG
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-sm font-extrabold">
              <span className="text-slate-600">合計預計產量</span>
              <span className="font-mono text-slate-900 whitespace-nowrap">
                {formatQty(totalSelectedQty)} KG
              </span>
            </div>

            <button
              type="button"
              disabled={selectedOrderIds.length < 2 || submitting}
              onClick={handleMergeSubmit}
              className="w-full h-11 rounded-2xl bg-[#007AFF] hover:bg-[#0066D6] active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold shadow-[0_8px_20px_-6px_rgba(0,122,255,0.45)] transition-all cursor-pointer"
            >
              {submitting ? "合併處理中..." : "確認建立合併生產單"}
            </button>
          </div>
        </div>

        {/* Existing Merged Production Orders */}
        <div className="bg-white rounded-3xl border border-slate-200/75 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)] p-5 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900">
              已合併單據（{groups.length} 筆）
            </h3>
          </div>

          {groups.length === 0 ? (
            <div className="py-8 text-center text-xs font-semibold text-slate-400">
              目前尚無啟用中的合併生產單
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {groups.map((grp) => {
                const members = grp.members || [];
                const grpTotalQty = members.reduce(
                  (sum, m) => sum + (parseFloat(m.target_qty) || 0),
                  0,
                );
                const completed = isGroupCompleted(grp);
                const isLoadingSheet = loadingSheetGroupId === grp.id;
                const isCompleting = completingGroupId === grp.id;
                return (
                  <div
                    key={grp.id}
                    className="rounded-3xl border border-slate-200/80 bg-[#FAFBFD] p-4 md:p-5 space-y-3.5 min-w-0"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="px-3 py-1 rounded-full bg-slate-900 text-white font-mono text-xs font-bold shrink-0">
                          合併生產單 #{grp.id}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                            completed
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                              : "bg-amber-50 text-amber-700 ring-1 ring-amber-200/80"
                          }`}
                        >
                          {completed ? "已製畢" : "尚未製畢"}
                        </span>
                        <span className="text-xs md:text-sm font-bold text-slate-800 truncate min-w-0">
                          {members[0]?.product_name || "成品"}
                        </span>
                        <span className="text-xs font-mono font-bold text-[#007AFF] whitespace-nowrap ml-auto">
                          合計 {formatQty(grpTotalQty)} KG
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2">
                        {completed ? (
                          <span className="h-9 px-3.5 rounded-xl bg-emerald-50/90 ring-1 ring-emerald-200/90 text-xs font-bold text-emerald-700 inline-flex items-center justify-center gap-1.5 select-none">
                            <CheckCircle2 size={14} /> 已製作完畢
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isCompleting}
                            onClick={() => handleCompleteMergedGroup(grp)}
                            className="h-9 px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white text-xs font-bold shadow-[0_6px_16px_-4px_rgba(22,163,74,0.42)] inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                          >
                            {isCompleting ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <CheckCircle2 size={14} />
                            )}
                            製作完畢
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isLoadingSheet}
                          onClick={() => handleOpenRawFormPreview(grp)}
                          className="h-9 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] active:scale-[0.98] text-white text-xs font-bold shadow-[0_6px_16px_-4px_rgba(0,122,255,0.38)] inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                        >
                          {isLoadingSheet ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Eye size={14} />
                          )}
                          預覽表單
                        </button>

                        <button
                          type="button"
                          onClick={() => openAddMemberModal(grp)}
                          className="h-9 px-3.5 rounded-xl bg-white hover:bg-sky-50/70 active:scale-[0.98] ring-1 ring-slate-200/90 text-xs font-bold text-slate-800 shadow-2xs inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Plus size={14} /> 加單
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDissolveGroup(grp.id)}
                          className="h-9 px-3.5 rounded-xl bg-rose-50/90 hover:bg-[#FF3B30] active:scale-[0.98] ring-1 ring-rose-200/90 text-xs font-bold text-[#E11D48] hover:text-white inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Trash2 size={14} /> 移除
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {members.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-2xl border border-slate-200/70 text-xs min-w-0"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono font-bold text-slate-900 truncate">
                              {m.order_number}
                            </span>
                            <span className="font-mono text-slate-500 whitespace-nowrap shrink-0">
                              {formatQty(m.target_qty)} KG
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                window.open(
                                  `/production/${m.production_order}`,
                                  "_blank",
                                  "noopener,noreferrer",
                                )
                              }
                              className="p-1.5 text-slate-500 hover:text-[#007AFF] hover:bg-sky-50 rounded-xl transition-colors cursor-pointer"
                              title="前往編輯／耗損回填"
                            >
                              <ExternalLink size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(grp.id, m)}
                              className="p-1.5 text-slate-400 hover:text-[#FF3B30] hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                              title="移除此生產單"
                              aria-label={`移除生產單 ${m.order_number}`}
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Merged Production Form Preview Modal */}
        {previewOrder && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-100 rounded-3xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <h4 className="text-base font-extrabold text-slate-900">
                  合併生產單 #{previewOrder.groupId} 預覽
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrintRawForm(previewOrder)}
                    className="px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Printer size={13} /> 列印表單
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewOrder(null)}
                    className="p-1.5 rounded-full text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                    aria-label="關閉預覽"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="p-4 md:p-7 overflow-y-auto flex-1">
                <div className="shadow-xl ring-1 ring-black/5 overflow-x-auto">
                  <MergedProductionFormTemplate order={previewOrder} />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Add Member Modal */}
        {addMemberModal.isOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h4 className="text-base font-extrabold text-slate-900">
                    加入生產單至合併生產單 #{addMemberModal.group?.id}
                  </h4>
                  <p className="text-xs font-bold text-slate-500 mt-0.5">
                    {addMemberModal.group?.members?.[0]?.product_name || "成品"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAddMemberModal({
                      isOpen: false,
                      group: null,
                      candidateIds: [],
                    })
                  }
                  className="text-slate-400 hover:text-slate-700 text-2xl leading-none cursor-pointer"
                >
                  ×
                </button>
              </div>
              <div className="p-5 space-y-2.5 max-h-80 overflow-y-auto">
                {(addMemberModal.candidates || []).length === 0 ? (
                  <div className="py-8 text-center text-xs font-semibold text-slate-400">
                    沒有可加入的同物料生產單
                  </div>
                ) : (
                  (addMemberModal.candidates || []).map((po) => {
                    const checked = addMemberModal.candidateIds.includes(po.id);
                    const matName =
                      po.product_profile?.name || po.product_name || "成品";
                    return (
                      <label
                        key={po.id}
                        className="flex items-center justify-between px-4 py-2.5 rounded-2xl border border-slate-200/80 hover:bg-slate-50 cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...addMemberModal.candidateIds, po.id]
                                : addMemberModal.candidateIds.filter(
                                    (id) => id !== po.id,
                                  );
                              setAddMemberModal((prev) => ({
                                ...prev,
                                candidateIds: next,
                              }));
                            }}
                            className="w-4 h-4 rounded text-[#007AFF] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900">
                              {po.order_number}
                            </div>
                            <div className="text-slate-500 truncate">
                              {matName}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-slate-600 whitespace-nowrap ml-2">
                          {formatQty(po.target_qty)} KG
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setAddMemberModal({
                      isOpen: false,
                      group: null,
                      candidateIds: [],
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAddMembers}
                  className="px-5 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-xs font-bold text-white cursor-pointer"
                >
                  確認加入
                </button>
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

      {printOrder && (
        <div className="hidden print:block w-full bg-white text-black mx-auto">
          <style>{`@media print { @page { size: A4 portrait; margin: 5mm; } }`}</style>
          <MergedProductionFormTemplate order={printOrder} />
        </div>
      )}
    </>
  );
}
