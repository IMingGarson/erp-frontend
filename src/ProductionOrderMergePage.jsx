import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Layers,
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
        className="w-full h-10 px-3.5 rounded-xl border border-slate-200/90 bg-white text-sm font-semibold text-slate-800 flex items-center justify-between gap-2 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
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
        <div className="absolute z-40 mt-1.5 w-full bg-white rounded-2xl border border-slate-200/90 shadow-xl overflow-hidden">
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
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs font-medium outline-none focus:border-blue-500"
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
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              全部成品（PRODUCT）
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
                      ? "bg-blue-50 text-blue-700"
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
    showConfirm(
      "解散合併生產單",
      `確定要解散合併生產單 #${orderId} 嗎？（原生產單不會被刪除）`,
      async () => {
        closeDialog();
        try {
          const res = await fetchWithAuth(
            `/api/production_order_merge_groups/${orderId}`,
            { method: "DELETE" },
          );
          if (!res.ok) throw new Error("解散合併生產單失敗");
          await fetchAll();
        } catch (err) {
          showAlert("錯誤", err.message, "error");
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

  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-7xl mx-auto bg-slate-50/70 min-h-screen font-sans text-slate-800 space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => navigate("/production")}
          className="self-start inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft size={14} /> 返回生產單管理
        </button>
        <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
          <Layers className="text-blue-600 shrink-0" size={26} />
          合併生產單工作台
        </h2>
        <p className="text-xs md:text-sm text-slate-500">
          僅篩選成品（PRODUCT）生產單進行同品項製料合併，包裝仍依原單與包裝單進行
        </p>
      </div>

      {/* Filter Bar */}
      <div className="bg-white/95 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-2xs p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-3 relative min-w-0">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={customerKeyword}
              onChange={(e) => setCustomerKeyword(e.target.value)}
              placeholder="搜尋客戶名稱或代號..."
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200/90 text-sm font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
            />
          </div>

          <div className="md:col-span-4 min-w-0">
            <FilterableProductOrderSelect
              value={selectedProductKey}
              onChange={setSelectedProductKey}
              options={productOptions}
            />
          </div>

          <div className="md:col-span-5 flex items-center gap-1.5 bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 h-10 min-w-0 overflow-hidden">
            <Calendar size={14} className="text-slate-400 shrink-0" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 outline-none min-w-0 flex-1"
            />
            <span className="text-slate-300 font-bold shrink-0">~</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 outline-none min-w-0 flex-1"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <label className="inline-flex items-center gap-2 text-xs md:text-sm font-bold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyUnmerged}
              onChange={(e) => setOnlyUnmerged(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>只顯示尚未合併生產單</span>
          </label>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Candidate Pool */}
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-extrabold text-slate-900">
              可合併成品生產單（{filteredOrders.length} 筆）
            </span>
            {lockedProductId && (
              <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold border border-blue-200/70">
                已鎖定同物料合併
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px] text-sm">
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
                    const pid = String(po.product_id || po.product_profile?.id);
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
                              ? "bg-blue-50/60 cursor-pointer"
                              : "hover:bg-slate-50 cursor-pointer"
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
                              className="text-blue-600 inline-block"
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
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                              {po.merge_group_id
                                ? `已併 #${po.merge_group_id}`
                                : "已合併"}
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
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-full bg-white border border-slate-200 font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 inline-flex items-center gap-1"
                >
                  <ChevronLeft size={14} /> 上一頁
                </button>
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
                  (pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      className={`w-8 h-8 rounded-full font-mono font-bold transition-colors ${
                        pageNum === safeCurrentPage
                          ? "bg-slate-900 text-white"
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
                  className="px-3 py-1.5 rounded-full bg-white border border-slate-200 font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 inline-flex items-center gap-1"
                >
                  下一頁 <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Selection Tray */}
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-5 space-y-4 lg:sticky lg:top-6 min-w-0">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              待合併清單（{selectedOrders.length} 張）
            </h3>
            {selectedOrderIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedOrderIds([])}
                className="text-xs font-bold text-slate-400 hover:text-rose-600"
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
                  <span className="font-mono font-bold text-blue-700 shrink-0 ml-2 whitespace-nowrap">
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
            className="w-full py-3 rounded-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold shadow-[0_6px_18px_rgba(37,99,235,0.28)] transition-all active:scale-98"
          >
            {submitting ? "合併處理中..." : "確認建立合併生產單"}
          </button>
        </div>
      </div>

      {/* Existing Merged Production Orders */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-5 md:p-6 space-y-4">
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groups.map((grp) => {
              const members = grp.members || [];
              const grpTotalQty = members.reduce(
                (sum, m) => sum + (parseFloat(m.target_qty) || 0),
                0,
              );
              return (
                <div
                  key={grp.id}
                  className="rounded-2xl border border-slate-200/85 bg-slate-50/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3 py-0.5 rounded-full bg-slate-900 text-white font-mono text-xs font-bold">
                        合併生產單 #{grp.id}
                      </span>
                      <span className="text-xs font-bold text-slate-700">
                        {members[0]?.product_name || "成品"}
                      </span>
                      <span className="text-xs font-mono font-bold text-blue-700 whitespace-nowrap">
                        合計 {formatQty(grpTotalQty)} KG
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openAddMemberModal(grp)}
                        className="px-3 py-1 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 inline-flex items-center gap-1"
                      >
                        <Plus size={12} /> 加單
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDissolveGroup(grp.id)}
                        className="px-3 py-1 rounded-full bg-rose-50 border border-rose-200/80 text-xs font-bold text-rose-700 hover:bg-rose-600 hover:text-white inline-flex items-center gap-1 transition-colors"
                      >
                        <Trash2 size={12} /> 解散
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between bg-white px-3.5 py-2 rounded-xl border border-slate-200/70 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-bold text-slate-900">
                            {m.order_number}
                          </span>
                          <span className="font-mono text-slate-500 whitespace-nowrap">
                            {formatQty(m.target_qty)} KG
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/production/${m.production_order}`)
                            }
                            className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg"
                            title="前往編輯／耗損回填"
                          >
                            <ExternalLink size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(grp.id, m)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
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

      {/* Add Member Modal */}
      {addMemberModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-base font-extrabold text-slate-900">
                加入生產單至合併生產單 #{addMemberModal.group?.id}
              </h4>
              <button
                type="button"
                onClick={() =>
                  setAddMemberModal({
                    isOpen: false,
                    group: null,
                    candidateIds: [],
                  })
                }
                className="text-slate-400 hover:text-slate-700 text-2xl leading-none"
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
                  return (
                    <label
                      key={po.id}
                      className="flex items-center justify-between px-4 py-2.5 rounded-2xl border border-slate-200/80 hover:bg-slate-50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-2.5">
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
                          className="w-4 h-4 rounded text-blue-600"
                        />
                        <span className="font-mono font-bold text-slate-900">
                          {po.order_number}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-slate-600 whitespace-nowrap">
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
                className="px-4 py-2 rounded-full bg-slate-100 text-xs font-bold text-slate-600"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmAddMembers}
                className="px-5 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white"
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
  );
}
