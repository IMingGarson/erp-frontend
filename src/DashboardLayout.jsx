import React, { useEffect, useState } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Boxes,
  Network,
  BadgePercent,
  TrendingUp,
  ReceiptText,
  TestTubes,
  Building2,
  Store,
  FileSpreadsheet,
  FileStack,
  Cog,
  PackagePlus,
  ShoppingCart,
  Calculator,
  UserCog,
  LogOut,
  Menu,
  X,
  Layers,
  Landmark,
} from "lucide-react";
import { useAuthStore } from "./store/authStore";

const MENU_GROUPS = [
  {
    group: "營運資料",
    items: [
      { path: "/", label: "庫存總覽與監控", icon: LayoutDashboard },
      { path: "/materials", label: "物料管理", icon: Boxes },
      { path: "/trace", label: "批號追溯與追蹤", icon: Network },
      {
        path: "/material-price",
        label: "供應商報價",
        icon: BadgePercent,
      },
      {
        path: "/impact-analysis",
        label: "成本影響",
        icon: TrendingUp,
      },
      {
        path: "/accounting-report",
        label: "財務會計報表",
        icon: ReceiptText,
      },
      {
        path: "/bank-accounts",
        label: "公司銀行帳戶",
        icon: Landmark,
      },
      {
        path: "/inhouse-stock",
        label: "廠內自製",
        icon: Boxes,
      },
    ],
  },
  {
    group: "研發專區",
    items: [{ path: "/bom-create", label: "配方研製", icon: TestTubes }],
  },
  {
    group: "往來單位",
    items: [
      { path: "/vendors", label: "客戶資料管理", icon: Building2 },
      {
        path: "/material-providers",
        label: "供應商資料管理",
        icon: Store,
      },
    ],
  },
  {
    group: "單據管理",
    items: [
      { path: "/requirement", label: "客戶訂購單管理", icon: FileSpreadsheet },
      { path: "/delivery-notes", label: "銷貨單管理", icon: FileStack },
      { path: "/production", label: "生產單管理", icon: Cog },
      { path: "/production-merge", label: "生產單併單", icon: Layers },
      { path: "/package-order", label: "包裝單管理", icon: PackagePlus },
      {
        path: "/purchase-requisitions",
        label: "採購單管理",
        icon: ShoppingCart,
      },
      { path: "/quotations", label: "客戶報價單管理", icon: Calculator },
    ],
  },
  {
    group: "系統管理",
    items: [{ path: "/users", label: "使用者管理", icon: UserCog }],
  },
];

const DEPARTMENT_MAP = {
  admin: "行政",
  manufacturing: "製造",
  rd: "研發",
  purchasing: "採購",
  employer: "老闆",
};

export default function DashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const isRD = useAuthStore((state) => state.isRD());
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const rawDepartment = user?.department?.toLowerCase() || "";
  const displayDepartment = DEPARTMENT_MAP[rawDepartment];

  useEffect(() => {
    if (!user || !displayDepartment) {
      console.warn("異常狀態：查無使用者或部門未對應，強制登出");
      logout();
      navigate("/login", { replace: true });
    }
  }, [user, displayDepartment, logout, navigate]);

  useEffect(() => {
    setIsDrawerOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const handleToggleDrawer = (e) => {
    e.stopPropagation();
    setIsDrawerOpen((prev) => !prev);
  };

  if (!user || !displayDepartment) {
    return null;
  }

  const username = user.username || "Guest";
  const avatarInitials = username.substring(0, 2).toUpperCase();

  const renderNavContent = () => (
    <>
      <div className="h-16 flex items-center justify-between px-5 border-b border-slate-800/90 bg-slate-950/60 shrink-0">
        <h1 className="font-black text-xl tracking-wider text-blue-400">
          ERP<span className="text-white">System</span>
        </h1>
        <button
          type="button"
          onClick={() => setIsDrawerOpen(false)}
          aria-label="關閉選單"
          className="w-8 h-8 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto custom-scrollbar">
        {MENU_GROUPS.map((group, idx) => (
          <div key={idx}>
            <h3 className="px-3 mb-2 text-[11px] font-bold text-slate-400/90 uppercase tracking-wider">
              {group.group}
            </h3>
            <ul className="space-y-1">
              {group.items.map((item) => {
                if (!isRD && group.group === "研發專區") {
                  return null;
                }
                const isActive = location.pathname === item.path;
                const Icon = item.icon;
                return (
                  <li key={item.path}>
                    <Link
                      to={item.path}
                      onClick={() => setIsDrawerOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all duration-200 ${
                        isActive
                          ? "bg-blue-600 text-white shadow-[0_4px_12px_rgba(37,99,235,0.35)]"
                          : "text-slate-400 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? "text-white" : "text-slate-400"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div
        onClick={handleLogout}
        className="p-3.5 border-t border-slate-800/90 bg-slate-950/40 hover:bg-slate-800/80 transition-colors cursor-pointer group shrink-0"
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-9 h-9 bg-gradient-to-tr from-blue-600 to-blue-400 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-inner flex-shrink-0">
              {avatarInitials}
            </div>

            <div className="overflow-hidden flex-1">
              <div className="text-sm font-bold text-white truncate group-hover:text-blue-400 transition-colors">
                {username}
              </div>
              <div className="text-[11px] font-medium text-slate-400 truncate">
                {displayDepartment}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 text-slate-400 group-hover:text-rose-400 transition-colors flex-shrink-0">
            <span className="text-xs font-semibold">登出</span>
            <LogOut className="w-4 h-4" />
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-screen print:h-auto bg-slate-50/70 font-sans overflow-hidden print:overflow-visible">
      {/* 桌機常駐側邊欄（1024px 以下隱藏，改由 Drawer 開啟） */}
      <aside className="hidden lg:flex w-64 bg-slate-900 text-slate-300 flex-col flex-shrink-0 shadow-xl border-r border-slate-800/80 z-20 print:hidden">
        {renderNavContent()}
      </aside>

      {/* 抽屜 Drawer 遮罩與滑出側邊欄 */}
      {isDrawerOpen && (
        <div
          onClick={() => setIsDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs transition-opacity print:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[82vw] bg-slate-900/95 backdrop-blur-xl text-slate-300 flex flex-col shadow-2xl border-r border-slate-800/80 transition-transform duration-300 ease-out print:hidden ${
          isDrawerOpen
            ? "translate-x-0"
            : "-translate-x-full pointer-events-none"
        }`}
      >
        {renderNavContent()}
      </aside>

      <div className="flex-1 flex flex-col min-w-0 print:block">
        {/* 頂部 Drawer 觸發列（支援 Mac 觸控板點擊與平板/小螢幕點選） */}
        <div className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/80 backdrop-blur-xl border-b border-slate-200/80 flex items-center justify-between print:hidden">
          <button
            type="button"
            onClick={handleToggleDrawer}
            aria-label="開啟導覽選單"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-100/90 hover:bg-slate-200/80 active:scale-95 text-slate-800 text-xs font-bold border border-slate-200/80 shadow-2xs transition-all cursor-pointer select-none"
          >
            <Menu className="w-4 h-4 text-blue-600" />
            <span>選單</span>
          </button>
          <span className="text-xs font-semibold text-slate-400 truncate">
            {displayDepartment} • {username}
          </span>
        </div>

        <main className="flex-1 overflow-x-hidden overflow-y-auto bg-slate-50/70 relative">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
