import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import CustomDialog from "./components/customDialog";
import { fetchWithAuth } from "./utils/fetchWithAuth";
import {
  Factory,
  Database,
  PackageCheck,
  Printer,
  Search,
  ChevronDown,
  FlaskConical,
  Check,
  Loader2,
  Layers,
  Eye,
  X,
} from "lucide-react";

const USEAGE_THRESHOLD = 1.8;

function getTodayString(formatted = false) {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return formatted ? `${yyyy}-${mm}-${dd}` : `${yyyy}${mm}${dd}`;
}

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
  } catch {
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

function roundToDisplay(num, type) {
  if (num === null || num === undefined || isNaN(num) || num === "") return 0;
  if (type === "PACK") return Math.ceil(Number(num));
  const value = Number(num);
  if (value === 0) return 0;
  if (Math.abs(value) >= 0.01) return Math.round(value * 100) / 100;
  return Number(value.toFixed(4));
}

function formatNum(num, type) {
  const rounded = roundToDisplay(num, type);
  if (rounded === 0) return "0";
  if (type === "PACK") return rounded.toString();
  return rounded.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

const formatValue = (num) => {
  if (num === null || num === undefined || num === "") return "0";
  return parseFloat(Number(num).toFixed(5)).toString();
};

const filterRawOnlyMaterials = (materials_info) => {
  if (!Array.isArray(materials_info)) return [];
  return materials_info.filter(
    (mat) => String(mat?.type || "").toUpperCase() === "RAW",
  );
};

const isPackagingOnlyOrder = (order) => {
  const mats = Array.isArray(order?.materials_info) ? order.materials_info : [];
  if (mats.length === 0) return false;
  const hasPackNode = mats.some(
    (info) =>
      info.is_pack === 1 ||
      info.is_pack === true ||
      String(info.type || "").toUpperCase() === "PACKAGING",
  );
  const hasRawNode = mats.some(
    (info) => String(info.type || "").toUpperCase() === "RAW",
  );
  return hasPackNode && !hasRawNode;
};

const buildOrderTreeWithChildren = (orderData) => {
  const allChildren = Array.isArray(orderData?.children_orders)
    ? orderData.children_orders
    : [];
  const orderMap = {};
  allChildren.forEach((child) => {
    child.children = [];
    if (child.order_number) {
      orderMap[child.order_number] = child;
    }
  });

  const rootChildren = [];
  allChildren.forEach((child) => {
    if (isPackagingOnlyOrder(child)) return;
    if (child.parent_id === orderData.order_number) {
      rootChildren.push(child);
    } else if (orderMap[child.parent_id]) {
      orderMap[child.parent_id].children.push(child);
    } else {
      rootChildren.push(child);
    }
  });

  return {
    ...orderData,
    children: rootChildren,
  };
};

const flattenRawOrdersForPrint = (orderNode) => {
  if (!orderNode || isPackagingOnlyOrder(orderNode)) return [];
  let list = [orderNode];
  const children = Array.isArray(orderNode.children)
    ? orderNode.children
    : Array.isArray(orderNode.children_orders)
      ? orderNode.children_orders
      : [];
  children.forEach((child) => {
    list = list.concat(flattenRawOrdersForPrint(child));
  });
  return list;
};

const getOrderTotalWeight = (materials_info) => {
  const rawMaterials = filterRawOnlyMaterials(materials_info);
  return rawMaterials.reduce((sum, mat) => {
    const unit = (mat.unit || "").toUpperCase();
    if (unit === "KG") {
      return sum + (parseFloat(mat.requiredQty) || 0);
    }
    return sum;
  }, 0);
};

const getFlattenedMaterials = (materials_info) => {
  const result = [];
  const rawMaterials = filterRawOnlyMaterials(materials_info);

  rawMaterials.forEach((mat) => {
    const materialCode = mat.code || "-";
    const batches = mat.batches || [];
    const usedBatches = batches.filter((b) => {
      const usedVal = parseFloat(b.used);
      return !isNaN(usedVal) && usedVal > 0;
    });

    if (usedBatches.length > 0) {
      usedBatches.forEach((b) => {
        result.push({
          code: materialCode,
          materialName: mat.materialName,
          requiredQty: parseFloat(mat.requiredQty) || 0,
          allocatedQty: parseFloat(b.used),
          input_bags: b.input_bags || "",
          empty_bags: b.empty_bags || "",
          batch_number: b.batch_number,
          unit: mat.unit || "kg",
          remark: mat.remark || "",
          type: mat.type,
          sequence_num: mat.sequence_num || "",
        });
      });
    } else {
      result.push({
        code: materialCode,
        materialName: mat.materialName,
        requiredQty: parseFloat(mat.requiredQty) || 0,
        allocatedQty: parseFloat(mat.requiredQty) || 0,
        input_bags: "",
        empty_bags: "",
        batch_number: materialCode,
        unit: mat.unit || "kg",
        remark: mat.remark || "",
        type: mat.type,
        sequence_num: mat.sequence_num || "",
      });
    }
  });

  return result;
};

const ProductionFormTemplate = ({ order }) => {
  if (!order) return null;

  const orderDateStr = new Date(order.created_at).toLocaleDateString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const flattenedMaterials = getFlattenedMaterials(order.materials_info);
  flattenedMaterials.sort(
    (a, b) =>
      (parseFloat(b.requiredQty) || 0) - (parseFloat(a.requiredQty) || 0),
  );

  let vInfo = {};
  try {
    vInfo =
      typeof order.vendor_info === "string"
        ? JSON.parse(order.vendor_info)
        : order.vendor_info || {};
  } catch {
    vInfo = {};
  }

  const rawShippingDate = vInfo.shipping_date
    ? vInfo.shipping_date.replace(/-/g, "/")
    : "";
  const displayShippingDate = `${rawShippingDate} ${vInfo.notes || ""}`.trim();
  const customerName = vInfo.name || "廠內自製預存";

  const totalWeight = getOrderTotalWeight(order.materials_info);
  const isWeightBased = totalWeight > 0;
  const displayQty = formatValue(order.target_qty);
  const displayUnit = isWeightBased
    ? "KG"
    : order.product_profile?.unit || "KG";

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
          <div className="text-right w-full">版次: 04 (內)</div>
          <div className="mt-2 w-full flex flex-col gap-2 text-left">
            <div className="flex items-baseline gap-2">
              <span className="whitespace-nowrap">交貨日期:</span>
              <span className="flex-1 border-b border-black text-left font-mono font-bold">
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
            <th className="border border-black py-0.5 px-2 w-36 text-center">
              原料批號
            </th>
          </tr>
        </thead>
        <tbody>
          {flattenedMaterials.length > 0 ? (
            flattenedMaterials.map((mat, i) => (
              <tr key={i} className="border-b border-black h-7">
                <td className="border border-black text-center">{i + 1}</td>
                <td className="border border-black text-center text-[10px] text-gray-700 font-mono tracking-tighter">
                  {mat.code}
                </td>
                <td className="border border-black text-left px-2">
                  <span className="truncate max-w-[200px]">
                    {mat.materialName}
                    {mat.remark && mat.remark.length > 0 && (
                      <span className="px-2 font-mono text-[12px]">
                        ({mat.remark})
                      </span>
                    )}
                  </span>
                </td>
                <td className="border border-black text-right px-2 font-mono font-bold text-[13px]">
                  {mat.input_bags}
                </td>
                <td className="border border-black text-right px-2 font-mono font-bold text-[13px]">
                  {mat.empty_bags}
                </td>
                <td className="border border-black text-right px-2 font-mono font-bold text-[13px]">
                  {formatValue(mat.allocatedQty)}
                </td>
                <td className="border border-black"></td>
                <td className="border border-black"></td>
                <td className="border border-black text-center font-mono font-bold text-[11px] tracking-wider">
                  {mat.batch_number}
                </td>
              </tr>
            ))
          ) : (
            <tr className="border-b border-black text-center h-7">
              <td colSpan="9" className="text-gray-400">
                無 RAW 原物料紀錄
              </td>
            </tr>
          )}
          {Array.from({
            length: Math.max(0, 10 - flattenedMaterials.length),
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
            <span className="w-16 inline-block border-b border-black"> </span>{" "}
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
            <span className="w-20 inline-block border-b border-black"> </span>{" "}
            kg
          </div>
          <div>
            袋重:{" "}
            <span className="w-20 inline-block border-b border-black"> </span>{" "}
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
            <span className="w-24 inline-block border-b border-black"> </span>
          </div>
          <div>
            生 產：
            <span className="w-24 inline-block border-b border-black"> </span>
          </div>
          <div className="flex flex-col items-center">
            <div className="mb-3">
              審 核：
              <span className="w-24 inline-block border-b border-black"> </span>
            </div>
            <div>
              領 料：
              <span className="w-24 inline-block border-b border-black"> </span>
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
              <span className="w-24 inline-block border-b border-black"> </span>
            </div>
          </div>
          <div className="text-[10px] font-normal self-end">表號: C-56</div>
        </div>
      </div>
    </div>
  );
};

const renderRawChildrenOrders = (childrenArr, depth = 1) => {
  if (!Array.isArray(childrenArr) || childrenArr.length === 0) return null;
  return childrenArr
    .filter((child) => !isPackagingOnlyOrder(child))
    .map((child) => (
      <div
        key={child.id}
        className="relative pt-6 border-t-[3px] border-dashed border-slate-300 mt-6"
      >
        {depth === 1 && (
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full text-xs font-bold tracking-widest shadow-sm bg-emerald-100 text-emerald-700">
            ▼ RAW 子生產單 ▼
          </div>
        )}
        <div className="shadow-xl ring-1 ring-black/5">
          <ProductionFormTemplate order={child} />
        </div>
        {renderRawChildrenOrders(child.children, depth + 1)}
      </div>
    ));
};

const TypeTag = ({ type }) => {
  const config = {
    RAW: {
      label: "原物料",
      css: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    SEMI: {
      label: "半成品",
      css: "bg-purple-50 text-purple-700 border-purple-200",
    },
    PACK: { label: "包材", css: "bg-amber-50 text-amber-700 border-amber-200" },
    PRODUCT: { label: "成品", css: "bg-blue-50 text-blue-700 border-blue-200" },
    PACKAGING: {
      label: "包裝",
      css: "bg-orange-50 text-orange-700 border-orange-200",
    },
    STICKER: {
      label: "標籤",
      css: "bg-orange-50 text-orange-700 border-orange-200",
    },
    OTHER: {
      label: "其他",
      css: "bg-slate-50 text-slate-700 border-slate-200",
    },
  };
  const typeData = config[type] || {
    label: type,
    css: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-block text-center min-w-[72px] px-3 py-1 rounded-lg text-sm uppercase tracking-widest font-bold border flex-shrink-0 shadow-sm ${typeData.css}`}
    >
      {typeData.label}
    </span>
  );
};

const FilterableDropdown = ({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  renderItem,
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
        className={`w-full min-h-[44px] px-4 py-2 rounded-xl text-sm flex justify-between items-center transition-all shadow-sm border ${
          disabled
            ? "bg-slate-50 text-slate-400 cursor-not-allowed border-slate-200"
            : isOpen
              ? "border-blue-500 ring-4 ring-blue-500/10 bg-blue-50/30"
              : "bg-white border-slate-200 hover:border-slate-300 text-slate-900"
        }`}
      >
        <span className="truncate pr-2 font-medium">
          {selectedOpt
            ? renderItem
              ? renderItem(selectedOpt)
              : selectedOpt.name
            : placeholder}
        </span>
        <ChevronDown
          size={18}
          className={`flex-shrink-0 transition-transform ${isOpen ? "rotate-180 text-blue-500" : "text-slate-400"}`}
        />
      </button>

      {isOpen && !disabled && (
        <div className="absolute z-50 top-[calc(100%+8px)] left-0 min-w-full w-max max-w-[90vw] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col max-h-72 overflow-hidden">
          <div className="p-3 border-b border-slate-100 bg-slate-50/50 sticky top-0 z-10">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                autoFocus
                className="w-full h-10 border border-slate-200 bg-white rounded-lg pl-10 pr-4 text-sm font-medium focus:outline-none focus:border-blue-500"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          <div className="overflow-y-auto flex-1 p-2">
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
                    className={`flex items-center justify-between px-4 py-3 text-sm rounded-xl cursor-pointer transition-all font-medium mb-1 ${
                      isSelected
                        ? "bg-blue-600 text-white shadow-md"
                        : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                  >
                    <span className="truncate pr-2">
                      {renderItem ? renderItem(opt) : opt.name}
                    </span>
                    {isSelected && <Check size={16} strokeWidth={3} />}
                  </div>
                );
              })
            ) : (
              <div className="px-4 py-8 text-center text-slate-400 text-sm font-medium">
                無符合的廠內自製成品
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const BatchRow = ({
  orderId,
  matId,
  batch,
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
      const parsedVal = parseFloat(val);
      if (isNaN(parsedVal) || parsedVal < 0) {
        setTempValue(batch.used);
        return;
      }
      if (parsedVal > batch.available) {
        val =
          matType === "PACK" || matType === "OTHER" || matType === "STICKER"
            ? Math.floor(batch.available).toString()
            : batch.available.toString();
      }
    }
    setTempValue(val);
    onSave(orderId, matId, batch.id, val);
  };

  const totalCapacity = parseFloat(batch.available) || 0;
  const usedQty = parseFloat(tempValue) || 0;
  const remainingQty = Math.max(0, totalCapacity - usedQty);
  const usagePercent =
    totalCapacity > 0 ? Math.min(100, (usedQty / totalCapacity) * 100) : 0;

  return (
    <div
      className={`relative flex flex-col bg-white border border-slate-200/80 rounded-[1.5rem] p-5 w-full min-h-[160px] ${isModified ? "border-amber-300 ring-2 ring-amber-400/20" : "shadow-sm"}`}
    >
      <div className="flex justify-between items-start mb-4">
        <div className="flex flex-col gap-1 min-w-0">
          <h4 className="text-[17px] font-bold text-slate-800 truncate font-mono">
            {batch.batch_number}
          </h4>
          {batch.received_date && (
            <span className="text-[11px] font-bold text-slate-400 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md w-fit">
              EXP: {new Date(batch.received_date).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 mb-5">
        {!readyOnly ? (
          <>
            <div className="relative flex-1">
              <input
                type="text"
                inputMode="decimal"
                value={tempValue}
                onChange={(e) => setTempValue(e.target.value)}
                className="w-full h-12 pl-4 pr-10 text-right text-lg font-mono font-bold rounded-[14px] outline-none border bg-slate-50 border-slate-200 text-slate-700 focus:bg-white focus:border-blue-400"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                {unit}
              </span>
            </div>
            <button
              type="button"
              onClick={handleInternalSave}
              disabled={!isModified}
              className={`h-12 px-5 rounded-[14px] font-bold text-[15px] transition-all border ${
                isModified
                  ? "bg-amber-500 text-white border-amber-600 hover:bg-amber-600"
                  : "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
              }`}
            >
              儲存
            </button>
          </>
        ) : (
          <div className="w-full h-12 bg-slate-50 border border-slate-100 rounded-[14px] flex items-center justify-end px-4">
            <span className="text-lg font-mono font-bold text-blue-600">
              {formatNum(tempValue, matType)}{" "}
              <span className="text-sm font-medium text-slate-400">{unit}</span>
            </span>
          </div>
        )}
      </div>

      <div className="mt-auto">
        <div className="flex justify-between items-end mb-2">
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              本次分配
            </span>
            <span className="text-[15px] font-bold font-mono text-blue-600">
              {formatNum(usedQty, matType)}
            </span>
          </div>
          <div className="flex flex-col text-right">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              剩餘庫存
            </span>
            <span className="text-[15px] font-bold text-slate-500 font-mono">
              {formatNum(remainingQty, matType)}
            </span>
          </div>
        </div>
        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full bg-blue-500 transition-all duration-300"
            style={{ width: `${usagePercent}%` }}
          />
        </div>
      </div>
    </div>
  );
};

const MaterialAllocationList = ({
  itemId,
  readyOnly = false,
  allocations,
  materials,
  expandedMaterials,
  toggleMaterialExpanded,
  handleBatchUsageSave,
}) => {
  const itemAlloc = allocations[itemId];
  if (!itemAlloc)
    return (
      <div className="p-4 text-slate-400 text-sm font-medium">
        尚未分配物料...
      </div>
    );

  const baseQty = itemAlloc._base_qty;
  const sortedMaterials = Object.entries(itemAlloc).filter(
    ([k]) => k !== "_base_qty" && k !== "_productId",
  );

  return (
    <div className="space-y-4 w-full min-w-0">
      {sortedMaterials.map(([matId, mat]) => {
        const matInfo = materials.find((m) => String(m.id) === String(matId));
        const isAdditive = matInfo?.is_additive;
        const limitPercent = parseFloat(matInfo?.legal_limit_percent);
        const totalAllocated = mat.batches.reduce(
          (sum, b) => sum + (parseFloat(b.used) || 0),
          0,
        );

        let hasAdditiveError = false;
        let usagePercent = 0;
        if (isAdditive && !isNaN(limitPercent) && baseQty) {
          usagePercent = (totalAllocated / baseQty) * 100;
          hasAdditiveError = usagePercent > limitPercent;
        }

        const isSemi = mat.type?.toUpperCase() === "SEMI";
        const canExpand = !isSemi;
        const isUnder = !isSemi && totalAllocated < mat.requiredQty - 0.0001;
        const expandedKey = `${itemId}-${matId}`;
        const isExpanded = expandedMaterials.includes(expandedKey);

        return (
          <div
            key={matId}
            className="border border-slate-200 rounded-3xl overflow-hidden bg-white shadow-sm"
          >
            <div
              className={`p-5 flex flex-col md:flex-row justify-between items-start md:items-center ${canExpand ? "cursor-pointer hover:bg-slate-50/80" : ""}`}
              onClick={() => canExpand && toggleMaterialExpanded(expandedKey)}
            >
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
                <span className="text-slate-400 text-sm w-4">
                  {canExpand ? (isExpanded ? "▼" : "▶") : ""}
                </span>
                <TypeTag type={mat.type} />
                {isAdditive && (
                  <span className="bg-orange-100 text-orange-700 px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 border border-orange-200">
                    <FlaskConical size={13} /> 法定添加物
                  </span>
                )}
                <span className="font-bold text-slate-800 truncate text-[16px]">
                  {mat.materialName}
                </span>
              </div>

              <div className="flex items-center gap-3 text-sm mt-3 md:mt-0">
                {hasAdditiveError ? (
                  <span className="font-bold text-red-700 bg-red-100 px-3 py-1.5 rounded-xl border border-red-200">
                    超標 {formatNum(usagePercent, 2)}%
                  </span>
                ) : !isSemi && isUnder ? (
                  <span className="font-bold text-amber-700 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200">
                    缺料 {formatNum(mat.requiredQty - totalAllocated, mat.type)}{" "}
                    {mat.unit}
                  </span>
                ) : !isSemi ? (
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                    已分配 {formatNum(totalAllocated, mat.type)} {mat.unit}
                  </span>
                ) : (
                  <span className="font-bold text-purple-700 bg-purple-50 px-3 py-1.5 rounded-xl border border-purple-200">
                    需生產 {formatNum(mat.requiredQty, mat.type)} {mat.unit}
                  </span>
                )}
              </div>
            </div>

            {isExpanded && !isSemi && (
              <div className="bg-slate-50/60 p-5 border-t border-slate-200/80">
                <div className="flex overflow-x-auto gap-4 pb-2">
                  {mat.batches.map((b) => (
                    <div key={b.id} className="w-[320px] flex-shrink-0">
                      <BatchRow
                        orderId={itemId}
                        matId={matId}
                        batch={b}
                        matType={mat.type}
                        unit={mat.unit}
                        onSave={handleBatchUsageSave}
                        readyOnly={readyOnly}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default function InHouseStockPage() {
  const navigate = useNavigate();
  const [materials, setMaterials] = useState([]);
  const [boms, setBoms] = useState([]);
  const [batches, setBatches] = useState([]);
  const [inHouseOrders, setInHouseOrders] = useState([]);
  const [packageOrders, setPackageOrders] = useState([]);
  const [productRelations, setProductRelations] = useState([]);

  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [targetQty, setTargetQty] = useState("");
  const [stockBatchNumber, setStockBatchNumber] = useState(
    () => `STK${getTodayString()}001`,
  );
  const [note, setNote] = useState("廠內預存成品庫存");

  const [orderItems, setOrderItems] = useState([]);
  const [activeTabId, setActiveTabId] = useState("");
  const [allocations, setAllocations] = useState({});
  const [expandedMaterials, setExpandedMaterials] = useState([]);

  const [detailedOrdersMap, setDetailedOrdersMap] = useState({});
  const [previewOrder, setPreviewOrder] = useState(null);
  const [printOrders, setPrintOrders] = useState([]);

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

  const toggleMaterialExpanded = (key) =>
    setExpandedMaterials((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );

  const fetchData = async () => {
    setLoading(true);
    try {
      const [matRes, bomRes, batchRes, poListRes, pkgRes, relRes] =
        await Promise.all([
          fetchWithAuth("/api/materials"),
          fetchWithAuth("/api/boms"),
          fetchWithAuth("/api/batches"),
          fetchWithAuth("/api/production_orders?is_root=true"),
          fetchWithAuth("/api/package_orders"),
          fetchWithAuth("/api/product_package_relations"),
        ]);

      const [matJson, bomJson, batchJson, poListJson, pkgJson, relJson] =
        await Promise.all([
          matRes.json(),
          bomRes.json(),
          batchRes.json(),
          poListRes.json(),
          pkgRes.json(),
          relRes.json(),
        ]);

      const loadedMaterials = matJson.data || matJson.results || matJson || [];
      const loadedOrders =
        poListJson.data || poListJson.results || poListJson || [];

      setMaterials(loadedMaterials);
      setBoms(bomJson.data || bomJson.results || bomJson || []);
      setBatches(batchJson.data || batchJson.results || batchJson || []);
      setInHouseOrders(
        (Array.isArray(loadedOrders) ? loadedOrders : []).filter(
          (po) => po.is_in_house || po.vendor_info?.code === "IN_HOUSE",
        ),
      );
      setPackageOrders(pkgJson.data || pkgJson.results || pkgJson || []);
      setProductRelations(relJson.data || relJson.results || relJson || []);
    } catch (err) {
      showAlert("錯誤", err.message || "載入資料失敗", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const inHouseProducts = useMemo(() => {
    return materials.filter((m) => m.type === "PRODUCT");
  }, [materials]);

  const selectedProduct = useMemo(() => {
    return (
      inHouseProducts.find((m) => String(m.id) === String(selectedProductId)) ||
      null
    );
  }, [inHouseProducts, selectedProductId]);

  const resolvedOrderNumber = useMemo(() => {
    const trimmed = (stockBatchNumber || "").trim();
    return trimmed || `STK${getTodayString()}001`;
  }, [stockBatchNumber]);

  useEffect(() => {
    if (!selectedProduct || Number(targetQty) <= 0) {
      setOrderItems([]);
      setActiveTabId("");
      return;
    }

    const qtyFrac = toFraction(targetQty);
    const generated = [];
    let childSeq = 1;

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

      generated.push({
        id: currentDraftId,
        parentDraftId,
        productId: mat.id,
        name: mat.name,
        type: mat.type,
        qty: fracToNumber(currentQtyFrac),
        _qtyFrac: currentQtyFrac,
        unit: mat.unit || "KG",
        productCode: mat.code,
        remark: note,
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
          buildDrafts(
            childMat.id,
            childQtyFrac,
            `${resolvedOrderNumber}-${childSeq++}`,
            currentDraftId,
          );
        }
      });
    };

    buildDrafts(selectedProduct.id, qtyFrac, resolvedOrderNumber, null);

    const matchedRel = productRelations.find(
      (r) => String(r.product) === String(selectedProduct.id),
    );
    const targetPo = matchedRel
      ? packageOrders.find(
          (p) => String(p.id) === String(matchedRel.package_order),
        )
      : null;

    if (
      targetPo &&
      Array.isArray(targetPo.packaging_info) &&
      targetPo.packaging_info.length > 0
    ) {
      generated.push({
        id: `${resolvedOrderNumber}-${childSeq++}`,
        parentDraftId: resolvedOrderNumber,
        productId: selectedProduct.id,
        name: `${selectedProduct.name} (包裝耗材)`,
        type: "PACKAGING",
        qty: Number(targetQty) || 0,
        _qtyFrac: qtyFrac,
        unit: targetPo.sales_unit || selectedProduct.unit || "KG",
        productCode: selectedProduct.code,
        remark: "包裝耗材",
        isPackagingNode: true,
        packaging_info: targetPo.packaging_info,
      });
    }

    setOrderItems(generated);
    setActiveTabId(generated[0]?.id || "");
  }, [
    selectedProduct,
    targetQty,
    resolvedOrderNumber,
    materials,
    boms,
    packageOrders,
    productRelations,
    note,
  ]);

  useEffect(() => {
    if (orderItems.length === 0) return;

    const newAllocations = {};
    const globalVirtualBatches = batches.map((b) => ({
      ...b,
      remaining_qty: parseFloat(b.remaining_qty),
    }));

    orderItems.forEach((item) => {
      const qtyValueF = item._qtyFrac;
      const itemReqs = {};

      if (item.isPackagingNode) {
        item.packaging_info.forEach((pkg) => {
          const targetMatId = pkg.material_id;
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
          (b) => String(b.parent?.id) === String(item.productId),
        );
        if (directChildren.length === 0) {
          itemReqs[item.productId] = {
            qtyFrac: qtyValueF,
            remark: "",
            sequence_num: "",
          };
        } else {
          directChildren.forEach((c) => {
            const childMat = c.child;
            if (!childMat) return;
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
          });
        }
      }

      const itemAlloc = {
        _base_qty: fracToNumber(qtyValueF),
        _productId: item.productId,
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
          remark: itemReqs[matIdStr].remark,
          sequence_num: itemReqs[matIdStr].sequence_num || "",
        };
      });

      newAllocations[item.id] = itemAlloc;
    });

    setAllocations(newAllocations);
  }, [orderItems, batches, boms, materials]);

  const handleBatchUsageSave = (orderId, matId, batchId, newVal) => {
    setAllocations((prev) => {
      const orderAlloc = { ...(prev[orderId] || {}) };
      const matData = { ...(orderAlloc[matId] || {}) };
      if (!matData.batches) return prev;
      const nextBatches = matData.batches.map((b) =>
        String(b.id) === String(batchId) ? { ...b, used: newVal } : b,
      );
      const totalAllocated = nextBatches.reduce(
        (sum, b) => sum + (parseFloat(b.used) || 0),
        0,
      );
      matData.batches = nextBatches;
      matData.isShortage = totalAllocated < matData.requiredQty - 0.0001;
      orderAlloc[matId] = matData;
      return { ...prev, [orderId]: orderAlloc };
    });
    showAlert("成功", "已更新批號分配用量", "success");
  };

  const buildFlattenedMaterialsPayload = () => {
    const matMap = new Map();
    orderItems.forEach((item) => {
      if (item.type === "PACKAGING") return;
      const itemAlloc = allocations[item.id] || {};
      Object.entries(itemAlloc).forEach(([key, mat]) => {
        if (key === "_base_qty" || key === "_productId") return;
        const mapKey = `${mat.code}__${mat.type}`;
        if (!matMap.has(mapKey)) {
          matMap.set(mapKey, {
            ...mat,
            requiredQty: Number(mat.requiredQty) || 0,
            batches: (mat.batches || []).map((b) => ({ ...b })),
          });
        } else {
          const existing = matMap.get(mapKey);
          existing.requiredQty += Number(mat.requiredQty) || 0;
          const bMap = new Map(existing.batches.map((b) => [b.id, b]));
          (mat.batches || []).forEach((b) => {
            if (bMap.has(b.id)) {
              const prevB = bMap.get(b.id);
              const prevUsed = parseFloat(prevB.used) || 0;
              const addUsed = parseFloat(b.used) || 0;
              prevB.used =
                prevUsed + addUsed > 0 ? String(prevUsed + addUsed) : "";
            } else {
              existing.batches.push({ ...b });
            }
          });
        }
      });
    });
    return Array.from(matMap.values());
  };

  const handleCreateInHouseProduction = async () => {
    if (!selectedProduct || Number(targetQty) <= 0) {
      return showAlert(
        "資料不完整",
        "請選擇廠內自製成品並輸入大於 0 的製作數量",
        "warning",
      );
    }

    const finalOrderNo = (stockBatchNumber || "").trim();
    if (!finalOrderNo) {
      return showAlert("資料不完整", "請輸入生產單號", "warning");
    }

    showConfirm(
      "建立生產單",
      `確定要以單號「${finalOrderNo}」為「${selectedProduct.name}」建立 ${targetQty} ${selectedProduct.unit || "KG"} 的廠內生產單並扣除批號庫存嗎？`,
      async () => {
        closeDialog();
        setIsSubmitting(true);
        try {
          const materialsInfo = buildFlattenedMaterialsPayload();
          const res = await fetchWithAuth(
            "/api/production_orders/create_in_house",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                product_id: selectedProduct.id,
                target_qty: Number(targetQty),
                batch_number: finalOrderNo,
                note: note || "廠內預存成品庫存",
                materials_info: materialsInfo,
              }),
            },
          );

          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || err.detail || "建立生產單失敗");
          }

          showAlert(
            "建立成功",
            `已完成廠內生產單「${finalOrderNo}」建立與批號扣庫！`,
            "success",
          );
          setTargetQty("");
          setStockBatchNumber("");
          await fetchData();
        } catch (err) {
          showAlert("錯誤", err.message, "error");
        } finally {
          setIsSubmitting(false);
        }
      },
    );
  };

  const fetchOrderTreeForPreview = async (po) => {
    if (detailedOrdersMap[po.id]) {
      return detailedOrdersMap[po.id];
    }
    const res = await fetchWithAuth(`/api/production_orders/${po.id}`);
    if (!res.ok) {
      throw new Error("載入生產單明細失敗");
    }
    const json = await res.json();
    const tree = buildOrderTreeWithChildren(json.data || json);
    setDetailedOrdersMap((prev) => ({ ...prev, [po.id]: tree }));
    return tree;
  };

  const handleOpenPreview = async (po) => {
    try {
      const tree = await fetchOrderTreeForPreview(po);
      setPreviewOrder(tree);
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    }
  };

  const handlePrintOrder = async (po) => {
    try {
      const tree = await fetchOrderTreeForPreview(po);
      const flatRawList = flattenRawOrdersForPrint(tree);
      setPrintOrders(flatRawList);
      setTimeout(() => {
        const originalTitle = document.title;
        document.title = `InHouse_RAW_${po.order_number}`;
        window.print();
        document.title = originalTitle;
      }, 150);
    } catch (err) {
      showAlert("錯誤", err.message, "error");
    }
  };

  const activeItem = orderItems.find((i) => i.id === activeTabId) || null;

  return (
    <>
      <div className="print:hidden p-6 md:p-8 max-w-7xl mx-auto bg-slate-50 min-h-screen font-sans text-slate-900">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-3">
            <Factory className="text-blue-600" size={30} />
            廠內自製
          </h2>
        </div>

        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 md:p-8 mb-8">
          <h3 className="text-lg font-semibold text-blue-600 mb-5 flex items-center gap-2">
            <Layers size={20} /> 1. 設定廠內自製成品與數量
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-2">
                廠內自製成品 <span className="text-red-500">*</span>
              </label>
              <FilterableDropdown
                value={selectedProductId}
                onChange={(val) => setSelectedProductId(val)}
                options={inHouseProducts}
                placeholder={loading ? "載入中..." : "選擇成品（PRODUCT）"}
                disabled={loading}
                renderItem={(m) => `[${m.code}] ${m.name}`}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-600 mb-2">
                預存製作數量 ({selectedProduct?.unit || "KG"}){" "}
                <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={targetQty}
                onChange={(e) => setTargetQty(e.target.value)}
                placeholder="例如: 1000"
                className="w-full h-11 px-4 bg-white border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-800 focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-600 mb-2">
                生產單號 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={stockBatchNumber}
                onChange={(e) => setStockBatchNumber(e.target.value)}
                placeholder="請輸入生產單號"
                className="w-full h-11 px-4 bg-white border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-800 focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <div className="mt-5">
            <label className="block text-sm font-medium text-slate-600 mb-2">
              備註
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full h-11 px-4 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:border-blue-500 outline-none"
            />
          </div>
        </div>

        {orderItems.length > 0 && (
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 md:p-8 mb-8">
            <h3 className="text-lg font-semibold text-blue-600 mb-5 flex items-center gap-2">
              <Database size={20} /> 2. 物料庫存分配
            </h3>

            <div className="flex overflow-x-auto border-b border-slate-200 mb-6">
              {orderItems.map((item) => {
                const isActive = item.id === activeTabId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTabId(item.id)}
                    className={`flex items-center gap-2 px-5 py-3 border-b-[3px] whitespace-nowrap font-semibold text-sm ${
                      isActive
                        ? "border-blue-600 text-blue-700 bg-blue-50/40"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <TypeTag type={item.type} />
                    <span>{item.name || item.productCode}</span>
                  </button>
                );
              })}
            </div>

            {activeItem && (
              <MaterialAllocationList
                itemId={activeItem.id}
                allocations={allocations}
                materials={materials}
                expandedMaterials={expandedMaterials}
                toggleMaterialExpanded={toggleMaterialExpanded}
                handleBatchUsageSave={handleBatchUsageSave}
              />
            )}

            <div className="mt-8 pt-6 border-t border-slate-100 flex justify-end gap-4">
              <button
                type="button"
                onClick={() => navigate("/production")}
                className="px-6 py-3 bg-white border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50"
              >
                前往生產單管理
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCreateInHouseProduction}
                className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <PackageCheck size={18} />
                )}
                建立生產單
              </button>
            </div>
          </div>
        )}

        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 md:p-8">
          <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <Printer size={20} className="text-slate-500" /> 3. 生產單預覽
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                  <th className="p-4">單號</th>
                  <th className="p-4">成品名稱</th>
                  <th className="p-4 text-right">製作數量</th>
                  <th className="p-4 text-center">建立日期</th>
                  <th className="p-4 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inHouseOrders.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="p-10 text-center text-slate-400">
                      尚無廠內生產單紀錄
                    </td>
                  </tr>
                ) : (
                  inHouseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/60">
                      <td className="p-4 font-mono font-bold text-slate-700">
                        {po.order_number}
                      </td>
                      <td className="p-4 font-bold text-slate-800">
                        {po.product_profile?.name || po.product_name}
                      </td>
                      <td className="p-4 text-right font-mono font-bold">
                        {formatNum(po.target_qty, "PRODUCT")}{" "}
                        {po.product_profile?.unit || "KG"}
                      </td>
                      <td className="p-4 text-center font-mono text-slate-500">
                        {po.created_at
                          ? new Date(po.created_at).toLocaleDateString("zh-TW")
                          : "-"}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(po)}
                            className="px-3 py-1.5 text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 inline-flex items-center gap-1"
                          >
                            <Eye size={13} /> 預覽表單
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintOrder(po)}
                            className="px-3 py-1.5 text-xs font-bold bg-slate-100 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-200 inline-flex items-center gap-1"
                          >
                            <Printer size={13} /> 列印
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

        {/* 預覽 Modal（母單 + RAW 子單，不含包裝單） */}
        {previewOrder && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-100 rounded-3xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <h4 className="text-base font-extrabold text-slate-900">
                  廠內生產單 {previewOrder.order_number} 預覽（RAW）
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrintOrder(previewOrder)}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Printer size={13} /> 列印表單
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewOrder(null)}
                    className="p-1.5 rounded-full text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                    aria-label="關閉預覽"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              <div className="p-4 md:p-7 overflow-y-auto flex-1 space-y-6">
                {!isPackagingOnlyOrder(previewOrder) && (
                  <div className="shadow-xl ring-1 ring-black/5 overflow-x-auto">
                    <ProductionFormTemplate order={previewOrder} />
                  </div>
                )}
                {renderRawChildrenOrders(previewOrder.children)}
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

      {printOrders.length > 0 && (
        <div className="hidden print:block w-full bg-white text-black mx-auto">
          <style>{`@media print { @page { size: A4 portrait; margin: 5mm; } .page-break { page-break-after: always; } }`}</style>
          {printOrders.map((po, idx) => (
            <div
              key={po.id || idx}
              className={idx === printOrders.length - 1 ? "" : "page-break"}
            >
              <ProductionFormTemplate order={po} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
