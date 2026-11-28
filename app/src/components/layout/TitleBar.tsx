// 无边框自定义顶栏：品牌徽标、侧栏折叠按钮、拖动区、底图切换、设置、Windows 窗口控制。

import { useEffect, useState } from "react";
import { Copy, Minus, PanelLeftClose, PanelLeftOpen, RotateCcw, Settings, Square, X } from "lucide-react";
import { isTauri } from "../../events/source";
import { prefsStore } from "../../prefs";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Tooltip } from "../ui/Tooltip";

async function currentTauriWindow() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

export interface TitleBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  hasSvg: boolean;
  hasTile: boolean;
  baseStyle: "svg" | "tile";
  hasMock: boolean;
  onRestartMock: () => void;
  onOpenSettings: () => void;
}

const BASE_OPTIONS = [
  { id: "svg" as const, label: "矢量" },
  { id: "tile" as const, label: "实景" },
];

export function TitleBar({
  sidebarOpen,
  onToggleSidebar,
  hasSvg,
  hasTile,
  baseStyle,
  hasMock,
  onRestartMock,
  onOpenSettings,
}: TitleBarProps) {
  const desktop = isTauri();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void currentTauriWindow()
      .then(async (win) => {
        const sync = () => {
          win
            .isMaximized()
            .then((v) => {
              if (active) setMaximized(v);
            })
            .catch(() => {});
        };
        sync();
        const off = await win.onResized(sync);
        if (active) unlisten = off;
        else off();
      })
      .catch(() => {});
    return () => {
      active = false;
      unlisten?.();
    };
  }, [desktop]);

  const minimize = () => {
    if (!desktop) return;
    void currentTauriWindow()
      .then((w) => w.minimize())
      .catch(() => {});
  };

  const toggleMaximize = () => {
    if (!desktop) return;
    void currentTauriWindow()
      .then(async (w) => {
        await w.toggleMaximize();
        setMaximized(await w.isMaximized());
      })
      .catch(() => {});
  };

  const closeWindow = () => {
    if (!desktop) return;
    void currentTauriWindow()
      .then((w) => w.close())
      .catch(() => {});
  };

  return (
    <header className="relative z-30 flex h-[38px] shrink-0 items-center bg-chrome border-b border-white/[0.075] pl-3 select-none">
      {/* 品牌徽标 */}
      <div
        data-tauri-drag-region
        className="mr-2.5 flex h-[22px] items-center justify-center rounded-[5px] bg-accent/[0.13] border border-accent/35 px-2 text-[11px] font-extrabold tracking-wider text-accent"
      >
        OTM
      </div>

      {/* 侧栏展开 / 收起 */}
      <Tooltip content={sidebarOpen ? "收起侧栏" : "展开侧栏"}>
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? "收起侧栏" : "展开侧栏"}
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-white/[0.07] hover:text-ink active:scale-95"
        >
          {sidebarOpen ? (
            <PanelLeftClose className="h-[15px] w-[15px]" strokeWidth={1.8} />
          ) : (
            <PanelLeftOpen className="h-[15px] w-[15px]" strokeWidth={1.8} />
          )}
        </button>
      </Tooltip>

      {/* 窗口拖动区域（双击最大化 / 还原） */}
      <div
        data-tauri-drag-region
        onDoubleClick={toggleMaximize}
        className="h-full flex-1 min-w-6"
      />

      {/* 右侧工具组 */}
      <div className="tools flex items-center gap-1.5 pr-1">
        {hasSvg && hasTile ? (
          <SegmentedControl
            value={baseStyle}
            options={BASE_OPTIONS}
            onChange={(next) => prefsStore.update((p) => ({ ...p, baseStyle: next }))}
          />
        ) : null}

        {hasMock ? (
          <Tooltip content="重放假数据">
            <button
              type="button"
              className="ib flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-white/[0.07] hover:text-ink active:scale-95"
              title="重放假数据"
              aria-label="重放假数据"
              onClick={onRestartMock}
            >
              <RotateCcw className="h-[14px] w-[14px]" strokeWidth={1.85} />
            </button>
          </Tooltip>
        ) : null}

        <Tooltip content="设置">
          <button
            type="button"
            className="ib group flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-white/[0.07] hover:text-ink active:scale-95"
            title="设置"
            aria-label="设置"
            onClick={onOpenSettings}
          >
            <Settings
              className="h-[15px] w-[15px] transition-transform duration-300 ease-out group-hover:rotate-45"
              strokeWidth={1.8}
            />
          </button>
        </Tooltip>
      </div>

      {/* Windows 风格窗口按钮 */}
      <div className="ml-1 flex h-full items-center border-l border-white/[0.07]">
        <button
          type="button"
          onClick={minimize}
          aria-label="最小化"
          className="flex h-full w-11 items-center justify-center text-ink-muted transition-colors duration-120 hover:bg-white/[0.07] hover:text-ink"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={toggleMaximize}
          aria-label={maximized ? "还原" : "最大化"}
          className="flex h-full w-11 items-center justify-center text-ink-muted transition-colors duration-120 hover:bg-white/[0.07] hover:text-ink"
        >
          {maximized ? (
            <Copy className="h-3 w-3 -scale-x-100" strokeWidth={1.6} />
          ) : (
            <Square className="h-3 w-3" strokeWidth={1.6} />
          )}
        </button>
        <button
          type="button"
          onClick={closeWindow}
          aria-label="关闭"
          className="flex h-full w-11 items-center justify-center text-ink-muted transition-colors duration-120 hover:bg-[#c42b1c] hover:text-white"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>
      </div>
    </header>
  );
}
