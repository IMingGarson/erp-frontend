import React, { useState, useEffect, useMemo } from "react";
import {
  Landmark,
  Plus,
  Edit2,
  Trash2,
  Search,
  Star,
  Copy,
  Check,
  Building2,
  CreditCard,
  RefreshCw,
} from "lucide-react";
import CustomDialog from "./components/customDialog";
import { fetchWithAuth } from "./utils/fetchWithAuth";

const extractArrayData = (json) => {
  if (json && Array.isArray(json.data)) return json.data;
  if (Array.isArray(json)) return json;
  return [];
};

const initialFormState = {
  bank_code: "",
  branch_code: "",
  bank_name: "",
  branch_name: "",
  account_number: "",
  account_holder: "",
  is_default: false,
  note: "",
  is_active: true,
};

export default function BankPage() {
  const [accounts, setAccounts] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [formData, setFormData] = useState(initialFormState);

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

  const fetchAccounts = async () => {
    setIsLoading(true);
    try {
      const url = includeInactive
        ? "/api/company_bank_accounts?include_inactive=true"
        : "/api/company_bank_accounts";
      const res = await fetchWithAuth(url);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "載入公司銀行帳戶失敗");
      }
      const json = await res.json();
      setAccounts(extractArrayData(json));
    } catch (err) {
      showAlert("錯誤", err.message || "銀行帳戶載入失敗", "error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, [includeInactive]);

  const filteredAccounts = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    if (!kw) return accounts;
    return accounts.filter((acc) => {
      return [
        acc.bank_code,
        acc.branch_code,
        acc.bank_name,
        acc.branch_name,
        acc.account_number,
        acc.account_holder,
        acc.note,
      ].some((field) =>
        String(field || "")
          .toLowerCase()
          .includes(kw),
      );
    });
  }, [accounts, searchTerm]);

  const stats = useMemo(() => {
    const activeCount = accounts.filter((a) => a.is_active !== false).length;
    const defaultAcc = accounts.find(
      (a) => a.is_default && a.is_active !== false,
    );
    return { activeCount, defaultAcc };
  }, [accounts]);

  const handleOpenCreate = () => {
    setEditingAccount(null);
    setFormData(initialFormState);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (acc) => {
    setEditingAccount(acc);
    setFormData({
      bank_code: acc.bank_code || "",
      branch_code: acc.branch_code || "",
      bank_name: acc.bank_name || "",
      branch_name: acc.branch_name || "",
      account_number: acc.account_number || "",
      account_holder: acc.account_holder || "",
      is_default: Boolean(acc.is_default),
      note: acc.note || "",
      is_active: acc.is_active !== false,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();

    const bankCode = formData.bank_code.trim();
    const branchCode = formData.branch_code.trim();
    const accountNumber = formData.account_number.trim();

    if (!/^\d+$/.test(bankCode)) {
      showAlert("提示", "銀行代號僅能包含數字", "warning");
      return;
    }
    if (!/^\d+$/.test(branchCode)) {
      showAlert("提示", "分行代號僅能包含數字", "warning");
      return;
    }
    if (!accountNumber) {
      showAlert("提示", "銀行帳號不可為空白", "warning");
      return;
    }

    setIsSubmitting(true);
    try {
      const url = editingAccount
        ? `/api/company_bank_accounts/${editingAccount.id}`
        : "/api/company_bank_accounts";
      const method = editingAccount ? "PUT" : "POST";

      const payload = {
        ...formData,
        bank_code: bankCode,
        branch_code: branchCode,
        bank_name: formData.bank_name.trim(),
        branch_name: formData.branch_name.trim(),
        account_number: accountNumber,
        account_holder: formData.account_holder.trim(),
        note: formData.note.trim(),
      };

      const res = await fetchWithAuth(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const resJson = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errData = resJson.data;
        const firstErr =
          typeof errData === "string"
            ? errData
            : errData && typeof errData === "object"
              ? Object.values(errData).flat().join("、")
              : null;
        throw new Error(firstErr || resJson.message || "儲存銀行帳戶失敗");
      }

      setIsModalOpen(false);
      showAlert(
        "成功",
        editingAccount ? "銀行帳戶已更新" : "銀行帳戶已新增",
        "success",
      );
      await fetchAccounts();
    } catch (err) {
      setIsModalOpen(false);
      showAlert("錯誤", err.message, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (acc) => {
    showConfirm(
      "停用確認",
      `確定要停用「${acc.bank_name} (${acc.account_number})」嗎？`,
      async () => {
        closeDialog();
        try {
          const res = await fetchWithAuth(
            `/api/company_bank_accounts/${acc.id}`,
            {
              method: "DELETE",
            },
          );
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.message || "停用失敗");
          }
          showAlert("成功", "已停用該銀行帳戶", "success");
          await fetchAccounts();
        } catch (err) {
          showAlert("錯誤", err.message, "error");
        }
      },
    );
  };

  const handleCopyAccount = async (acc) => {
    try {
      await navigator.clipboard.writeText(acc.account_number || "");
      setCopiedId(acc.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      showAlert("提示", "無法存取剪貼簿，請手動複製帳號", "info");
    }
  };

  return (
    <div className="p-5 md:p-8 lg:p-10 max-w-[1400px] mx-auto bg-slate-50/60 min-h-screen font-sans text-slate-800 w-full">
      {/* 頁首 */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 tracking-tight">
            公司銀行帳戶
          </h2>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-full shadow-[0_4px_12px_rgba(37,99,235,0.25)] transition-all text-xs md:text-sm font-bold flex items-center justify-center gap-2 active:scale-95 shrink-0"
        >
          <Plus size={17} strokeWidth={2.5} />
          <span>新增銀行帳戶</span>
        </button>
      </div>

      {/* 頂部摘要卡片 (PC 3欄 / Tablet 2欄) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        <div className="bg-white/90 backdrop-blur-xl rounded-[24px] border border-slate-200/80 shadow-2xs p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Landmark size={20} strokeWidth={2.2} />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              啟用中帳戶
            </div>
            <div className="text-2xl font-mono font-extrabold text-slate-900">
              {stats.activeCount}
            </div>
          </div>
        </div>

        <div className="bg-white/90 backdrop-blur-xl rounded-[24px] border border-slate-200/80 shadow-2xs p-5 flex items-center gap-4 sm:col-span-1 lg:col-span-2">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Star size={20} strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              預設收付款帳戶
            </div>
            {stats.defaultAcc ? (
              <div className="text-sm md:text-base font-extrabold text-slate-900 truncate">
                {stats.defaultAcc.bank_name} {stats.defaultAcc.branch_name}
                <span className="ml-2 font-mono text-blue-600">
                  {stats.defaultAcc.account_number}
                </span>
              </div>
            ) : (
              <div className="text-sm font-semibold text-slate-400">
                尚未設定預設帳戶
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 搜尋與篩選工具列 */}
      <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-2xs p-4 md:p-5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜尋銀行名稱、代號、帳號或戶名..."
            className="w-full h-10 pl-10 pr-4 bg-slate-50/70 border border-slate-200/90 rounded-full text-sm font-semibold text-slate-800 outline-none focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none px-3 py-1.5 rounded-full bg-slate-100/80 hover:bg-slate-200/70 transition-colors">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            顯示已停用帳戶
          </label>
          <button
            type="button"
            onClick={fetchAccounts}
            className="p-2 rounded-full bg-slate-100/90 hover:bg-slate-200/80 text-slate-600 transition-colors"
            title="重新整理"
          >
            <RefreshCw size={15} className={isLoading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* 主清單區：PC 為 Table，Tablet/小螢幕為 Cards */}
      <div className="bg-white rounded-[28px] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] border border-slate-200/80 overflow-hidden">
        {isLoading ? (
          <div className="p-16 text-center text-slate-400 font-bold text-sm">
            資料載入中...
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-16 text-center text-slate-400 font-bold text-sm">
            目前沒有符合條件的銀行帳戶紀錄
          </div>
        ) : (
          <>
            {/* Desktop Table (lg+) */}
            <div className="hidden lg:block overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    <th className="py-4 px-6">銀行 / 分行資訊</th>
                    <th className="py-4 px-5">代號</th>
                    <th className="py-4 px-5">銀行帳號</th>
                    <th className="py-4 px-5">戶名</th>
                    <th className="py-4 px-5 text-center">狀態</th>
                    <th className="py-4 px-5">備註</th>
                    <th className="py-4 px-6 text-center w-[120px]">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredAccounts.map((acc) => (
                    <tr
                      key={acc.id}
                      className={`hover:bg-slate-50/80 transition-colors group ${
                        acc.is_active === false ? "opacity-60" : ""
                      }`}
                    >
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-2.5">
                          <span className="font-extrabold text-slate-900">
                            {acc.bank_name}
                          </span>
                          {acc.is_default && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                              <Star
                                size={11}
                                className="fill-amber-500 text-amber-500"
                              />
                              預設
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-slate-500 mt-0.5">
                          {acc.branch_name}
                        </div>
                      </td>
                      <td className="py-4 px-5 font-mono font-bold text-slate-700">
                        {acc.bank_code} - {acc.branch_code}
                      </td>
                      <td className="py-4 px-5">
                        <div className="inline-flex items-center gap-2">
                          <span className="font-mono font-extrabold text-slate-900 tracking-tight">
                            {acc.account_number}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyAccount(acc)}
                            className="p-1.5 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="複製帳號"
                          >
                            {copiedId === acc.id ? (
                              <Check size={14} className="text-emerald-600" />
                            ) : (
                              <Copy size={14} />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-4 px-5 font-bold text-slate-800">
                        {acc.account_holder}
                      </td>
                      <td className="py-4 px-5 text-center">
                        <span
                          className={`inline-block px-3 py-1 rounded-full text-[11px] font-bold border ${
                            acc.is_active === false
                              ? "bg-slate-100 text-slate-500 border-slate-200/80"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                          }`}
                        >
                          {acc.is_active === false ? "已停用" : "啟用中"}
                        </span>
                      </td>
                      <td
                        className="py-4 px-5 text-xs font-medium text-slate-500 max-w-[200px] truncate"
                        title={acc.note || ""}
                      >
                        {acc.note || "-"}
                      </td>
                      <td className="py-4 px-6 text-center">
                        <div className="flex items-center justify-center gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(acc)}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-full transition-colors"
                            title="編輯"
                          >
                            <Edit2 size={15} />
                          </button>
                          {acc.is_active !== false && (
                            <button
                              type="button"
                              onClick={() => handleDelete(acc)}
                              className="p-2 text-rose-600 hover:bg-rose-50 rounded-full transition-colors"
                              title="停用"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Tablet / Mobile Card Grid (< lg) */}
            <div className="lg:hidden p-4 md:p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className={`rounded-3xl border p-5 transition-all space-y-3.5 ${
                    acc.is_active === false
                      ? "bg-slate-50/70 border-slate-200/70 opacity-70"
                      : "bg-white border-slate-200/85 hover:border-slate-300 shadow-2xs"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-extrabold text-slate-900">
                          {acc.bank_name}
                        </span>
                        {acc.is_default && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                            <Star
                              size={10}
                              className="fill-amber-500 text-amber-500"
                            />
                            預設
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <Building2 size={12} className="text-slate-400" />
                        <span>
                          {acc.branch_name} ({acc.bank_code}-{acc.branch_code})
                        </span>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                        acc.is_active === false
                          ? "bg-slate-100 text-slate-500 border-slate-200/80"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                      }`}
                    >
                      {acc.is_active === false ? "已停用" : "啟用中"}
                    </span>
                  </div>

                  <div className="bg-slate-50/80 rounded-2xl p-3.5 border border-slate-200/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-semibold flex items-center gap-1">
                        <CreditCard size={12} /> 銀行帳號
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-extrabold text-sm text-slate-900">
                          {acc.account_number}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyAccount(acc)}
                          className="p-1 rounded-full text-slate-400 hover:text-blue-600"
                        >
                          {copiedId === acc.id ? (
                            <Check size={13} className="text-emerald-600" />
                          ) : (
                            <Copy size={13} />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-semibold">戶名</span>
                      <span className="font-bold text-slate-800">
                        {acc.account_holder}
                      </span>
                    </div>
                    {acc.note && (
                      <div className="pt-1 border-t border-slate-200/60 text-slate-500">
                        {acc.note}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(acc)}
                      className="px-3.5 py-1.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white text-xs font-bold transition-all inline-flex items-center gap-1"
                    >
                      <Edit2 size={13} /> 編輯
                    </button>
                    {acc.is_active !== false && (
                      <button
                        type="button"
                        onClick={() => handleDelete(acc)}
                        className="px-3.5 py-1.5 rounded-full bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white text-xs font-bold transition-all inline-flex items-center gap-1"
                      >
                        <Trash2 size={13} /> 停用
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 新增 / 編輯 Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[80] bg-slate-900/45 backdrop-blur-sm flex justify-center items-center p-4">
          <div className="bg-white rounded-[28px] shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200/80">
            <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/70 shrink-0">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Landmark size={16} strokeWidth={2.4} />
                </span>
                <span>
                  {editingAccount ? "編輯公司銀行帳戶" : "新增公司銀行帳戶"}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100/80 text-slate-500 hover:text-slate-800 hover:bg-slate-200/80 text-lg font-bold transition-colors"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="p-5 md:p-6 space-y-4 overflow-y-auto custom-scrollbar"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    銀行代號 *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={formData.bank_code}
                    onChange={(e) =>
                      setFormData({ ...formData, bank_code: e.target.value })
                    }
                    placeholder="例如: 808"
                    className="w-full h-11 px-4 bg-white border border-slate-200/90 rounded-xl text-sm font-mono font-bold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    分行代號 *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={formData.branch_code}
                    onChange={(e) =>
                      setFormData({ ...formData, branch_code: e.target.value })
                    }
                    placeholder="例如: 0123"
                    className="w-full h-11 px-4 bg-white border border-slate-200/90 rounded-xl text-sm font-mono font-bold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    銀行名稱 *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={formData.bank_name}
                    onChange={(e) =>
                      setFormData({ ...formData, bank_name: e.target.value })
                    }
                    placeholder="例如: 玉山銀行"
                    className="w-full h-11 px-4 bg-white border border-slate-200/90 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                    分行名稱 *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={formData.branch_name}
                    onChange={(e) =>
                      setFormData({ ...formData, branch_name: e.target.value })
                    }
                    placeholder="例如: 信義分行"
                    className="w-full h-11 px-4 bg-white border border-slate-200/90 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                  銀行帳號 *
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={formData.account_number}
                  onChange={(e) =>
                    setFormData({ ...formData, account_number: e.target.value })
                  }
                  placeholder="請輸入完整銀行帳號"
                  className="w-full h-11 px-4 bg-white border border-slate-200/90 rounded-xl text-sm font-mono font-extrabold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                  戶名 *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={formData.account_holder}
                  onChange={(e) =>
                    setFormData({ ...formData, account_holder: e.target.value })
                  }
                  placeholder="例如: 基香食品有限公司"
                  className="w-full h-11 px-4 bg-white border border-slate-200/90 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                  備註
                </label>
                <textarea
                  rows={2}
                  value={formData.note}
                  onChange={(e) =>
                    setFormData({ ...formData, note: e.target.value })
                  }
                  placeholder="選填，例如：主要收款帳戶"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200/90 rounded-2xl text-sm font-medium text-slate-800 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-bold text-slate-800 select-none">
                  <input
                    type="checkbox"
                    checked={formData.is_default}
                    onChange={(e) =>
                      setFormData({ ...formData, is_default: e.target.checked })
                    }
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  設為預設帳戶
                </label>

                {editingAccount && (
                  <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-bold text-slate-800 select-none">
                    <input
                      type="checkbox"
                      checked={formData.is_active}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          is_active: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    啟用狀態
                  </label>
                )}
              </div>

              <div className="pt-3 flex justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 text-slate-600 bg-slate-100/90 hover:bg-slate-200/80 text-xs md:text-sm font-bold rounded-full transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-7 py-2.5 text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-xs md:text-sm font-bold rounded-full shadow-2xs transition-all active:scale-95"
                >
                  {isSubmitting ? "儲存中..." : "儲存帳戶"}
                </button>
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
