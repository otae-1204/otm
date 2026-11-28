import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import "./styles/index.css";
import { App } from "./App";
import { MiniApp } from "./mini/MiniApp";
import { isMiniView, logToShell, windowLabel } from "./overlay/bridge";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { TooltipProvider } from "./components/ui/Tooltip";
import { dataStore } from "./data/loader";
import { mockHandle, mockSource } from "./events/mock";
import { isTauri, tauriSource, type EventSource } from "./events/source";
import { followRaid } from "./map/follow";
import { fromSnapshot, store } from "./state";
import { startPrefsSync } from "./prefsSync";
import type { StateSnapshot } from "./types";
import { prefsStore } from "./prefs";

const mini = isMiniView();
if (mini) {
  document.body.classList.add("mini-window");
  window.addEventListener("error", (e) => logToShell(`界面错误 ${e.message} @ ${e.filename}:${e.lineno}`));
  window.addEventListener("unhandledrejection", (e) => logToShell(`未处理的错误 ${String(e.reason)}`));
  logToShell(
    `叠加层窗口挂载：label=${windowLabel() ?? "无"} ${location.href} ${window.innerWidth}×${window.innerHeight}`,
  );
}

dataStore.start();
startPrefsSync();

function followRaidIfNeeded() {
  prefsStore.update(followRaid);
}

function applySnapshot(snap: StateSnapshot) {
  if (snap.raid) followRaidIfNeeded();
  store.reset(fromSnapshot(snap));
}

const source: EventSource = isTauri()
  ? tauriSource(applySnapshot)
  : mockSource(applySnapshot, (h) => {
      mockHandle.current = h;
      h.setSpeed(prefsStore.get().mockSpeed);
    });

source.start((ev) => {
  if (ev.type === "raid_loading" || ev.type === "raid_started") followRaidIfNeeded();
  store.apply(ev);
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <ErrorBoundary className="full">{mini ? <MiniApp /> : <App />}</ErrorBoundary>
      </TooltipProvider>
    </MotionConfig>
  </StrictMode>,
);
