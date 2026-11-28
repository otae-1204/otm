// 主界面：顶部自定义无边框栏 + 左侧可折叠固定停靠栏 + 右侧全幅地图画布。

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { layerName } from "./data/annotations";
import { layerOfPoint } from "./data/floors";
import type { MapMeta } from "./data/mapsMeta";
import { mapChoices, mapName } from "./data/mapsMeta";
import { effectiveFilters, prefsStore, usePrefs } from "./prefs";
import { store, useAppState } from "./state";
import { trailShowsOn } from "./map/follow";
import { filterAnnotations, useAnnotations, useData, useMapResolution } from "./map/useMapData";
import { MapView, type MapControlsHandle } from "./map/MapView";
import { mockHandle } from "./events/mock";
import { useOverlayHost } from "./overlay/host";
import { withSeason } from "./data/season/annotations";
import { countStore, todayFor, useCounts, useSeason } from "./data/season/store";
import { EASE_TACTICAL } from "./lib/motion";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { TitleBar } from "./components/layout/TitleBar";
import { FloorSelector, type FloorEntry } from "./components/layout/FloorSelector";
import { ZoomControls } from "./components/layout/ZoomControls";
import { PresetTabs } from "./components/filters/PresetTabs";
import { FilterPanel } from "./components/filters/FilterPanel";
import { MapPickerPopover, StatusBar } from "./components/status/StatusBar";
import { SeasonSheet } from "./components/season/SeasonSheet";
import { SettingsSheet } from "./components/settings/SettingsSheet";

const SIDEBAR_W = 244;

function floorEntries(meta: MapMeta | null): FloorEntry[] {
  if (!meta?.layers || meta.layers.length === 0) return [];
  const rows = meta.layers.map((l, i) => {
    const hs = (l.extents ?? []).map((e) => e.height[0]);
    return { index: i, label: layerName(l.name), h: hs.length ? Math.min(...hs) : 0 };
  });
  rows.push({ index: -1, label: "地面", h: 0 });
  return rows.sort((a, b) => b.h - a.h).map(({ index, label }) => ({ index, label }));
}

export function App() {
  useOverlayHost();
  const state = useAppState();
  const prefs = usePrefs();
  const data = useData();
  const { gameMap, playerMap, meta, upstream } = useMapResolution(state, prefs, data);
  const baseSet = useAnnotations(data, upstream);
  const season = useSeason();
  const set = useMemo(() => withSeason(baseSet, season.pack, meta), [baseSet, season.pack, meta]);
  const counts = useCounts();
  const today = todayFor(season.pack, state.mode, counts);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mapMenuOpen, setMapMenuOpen] = useState(false);
  const [doc, setDoc] = useState<{ type: string; index: number } | null>(null);
  const [settings, setSettings] = useState(false);
  const [manualLayer, setManualLayer] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const mapControlsRef = useRef<MapControlsHandle | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const onPlayerMap = trailShowsOn(playerMap, gameMap);
  const viewPosition = onPlayerMap ? state.position : null;
  const viewTrail = onPlayerMap ? state.trail : [];

  const pickMap = (g: string | null) => {
    if (!playerMap) {
      const s = store.get();
      if (s.trail.length > 0 || s.position) store.set({ ...s, trail: [], position: null });
    }
    prefsStore.update((p) => ({ ...p, manualMap: g }));
  };

  const autoLayer = useMemo(() => {
    const p = viewPosition;
    if (!meta?.layers || meta.layers.length === 0 || !p) return -1;
    return layerOfPoint(meta.layers, p);
  }, [meta, viewPosition]);

  const lastAuto = useRef(autoLayer);
  useEffect(() => {
    const prev = lastAuto.current;
    lastAuto.current = autoLayer;
    if (prev >= 0 && autoLayer >= 0 && prev !== autoLayer) setManualLayer(null);
  }, [autoLayer]);

  useEffect(() => {
    setManualLayer(null);
    lastAuto.current = -1;
    setDoc(null);
  }, [meta?.key]);

  useEffect(() => {
    setDoc(null);
  }, [season.pack]);

  const seasonDoc = useMemo(() => {
    const pack = season.pack;
    if (!pack || !doc) return null;
    const p = pack.maps.find((m) => m.key === meta?.key)?.points[doc.index];
    const t = p ? pack.types.find((x) => x.id === p.type) : undefined;
    return p && t ? { point: p, type: t } : null;
  }, [season.pack, doc, meta]);

  const layer = manualLayer ?? autoLayer;
  const floors = useMemo(() => floorEntries(meta), [meta]);
  const allFloors = prefs.floorAll;

  const visible = useMemo(
    () => filterAnnotations(set, prefs, meta, allFloors ? "all" : layer),
    [set, prefs, meta, layer, allFloors],
  );

  const trailOn = effectiveFilters(prefs).trail;
  const ageSeconds = viewPosition ? Math.max(0, (now - Date.parse(viewPosition.time)) / 1000) : null;
  const stale = !!viewPosition && ageSeconds !== null && ageSeconds >= prefs.staleSeconds;

  const hasSvg = !!meta?.svgPath;
  const hasTile = !!meta?.tilePath;
  const style: "svg" | "tile" = hasSvg && hasTile ? prefs.baseStyle : hasSvg ? "svg" : "tile";
  const choices = useMemo(
    () => mapChoices(data.maps, data.mapsMeta ?? [], data.zh),
    [data.maps, data.mapsMeta, data.zh],
  );
  const mapLabel = mapName(upstream, data.zh, gameMap);

  const pickMapByKey = (key: string) => {
    const c = choices.find((x) => x.normalizedName === key);
    if (c) pickMap(c.gameMap);
  };

  const openSeason = () => {
    const pack = season.pack;
    if (!pack) return;
    const here = pack.maps.find((m) => m.key === meta?.key);
    const pts = here?.points ?? [];
    if (pts.length > 0) {
      const pos = onPlayerMap ? state.position : null;
      let best = 0;
      if (pos) {
        let bd = Infinity;
        pts.forEach((p, i) => {
          const d = Math.hypot(p.x - pos.x, p.z - pos.z);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
      }
      setDoc({ type: pts[best].type, index: best });
      return;
    }
    const first = pack.maps.find((m) => m.points.length > 0);
    if (!first) return;
    if (first.key !== meta?.key) pickMapByKey(first.key);
    setDoc({ type: first.points[0].type, index: 0 });
  };

  const statusProps = {
    state,
    season: today,
    meta,
    gameMap,
    mapLabel,
    choices,
    layer,
    staleSeconds: prefs.staleSeconds,
    ageSeconds,
    manualMap: prefs.manualMap,
    onPickMap: pickMap,
    onOpenSeason: openSeason,
    mapMenuOpen,
    onToggleMapMenu: () => setMapMenuOpen((o) => !o),
  };

  return (
    <div className="app">
      <TitleBar
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => {
          setMapMenuOpen(false);
          setSidebarOpen((o) => !o);
        }}
        hasSvg={hasSvg}
        hasTile={hasTile}
        baseStyle={style}
        hasMock={mockHandle.current !== null}
        onRestartMock={() => {
          mockHandle.current?.restart();
          setManualLayer(null);
        }}
        onOpenSettings={() => setSettings(true)}
      />

      <div className="otm-workspace">
        {/* 左侧固定停靠栏（收起时宽度归零，右侧地图占满全窗） */}
        <motion.aside
          initial={false}
          animate={{ width: sidebarOpen ? SIDEBAR_W : 0 }}
          transition={{ duration: 0.2, ease: EASE_TACTICAL }}
          className="relative z-20 shrink-0 overflow-hidden bg-chrome"
        >
          <div
            style={{ width: SIDEBAR_W }}
            className="flex h-full flex-col border-r border-white/[0.075]"
          >
            {sidebarOpen ? <StatusBar {...statusProps} variant="sidebar" /> : null}
            <PresetTabs />
            <FilterPanel set={set} />
          </div>
        </motion.aside>

        {/* 地图选择弹层挂在工作区层级，不被侧栏裁剪 */}
        <MapPickerPopover
          open={mapMenuOpen}
          choices={choices}
          manualMap={prefs.manualMap}
          sidebarOpen={sidebarOpen}
          onPickMap={pickMap}
          onClose={() => setMapMenuOpen(false)}
        />

        {/* 右侧全幅地图画布 */}
        <main className="otm-stage">
          <ErrorBoundary>
            <MapView
              meta={meta}
              style={style}
              zh={data.zh}
              layer={allFloors ? "all" : layer}
              visible={visible}
              clusterIcon={prefs.clusterIcon}
              tileBrightness={prefs.tileBrightness}
              position={viewPosition}
              trail={viewTrail}
              trailOn={trailOn}
              stale={stale}
              ageSeconds={ageSeconds}
              onSeason={(a) => setDoc(a?.season ?? null)}
              controlsRef={mapControlsRef}
            />
          </ErrorBoundary>

          {!sidebarOpen ? <StatusBar {...statusProps} variant="floating" /> : null}

          <FloorSelector
            floors={floors}
            allFloors={allFloors}
            layer={layer}
            autoLayer={autoLayer}
            visibleCount={visible.length}
            hidden={!!seasonDoc}
            onSelectFloor={(index) => {
              prefsStore.update((p) => ({ ...p, floorAll: false }));
              setManualLayer(index === autoLayer ? null : index);
            }}
          />

          <ZoomControls
            onZoomIn={() => mapControlsRef.current?.zoomIn()}
            onZoomOut={() => mapControlsRef.current?.zoomOut()}
            onFit={() => mapControlsRef.current?.fit()}
          />

          <AnimatePresence>
            {seasonDoc ? (
              <SeasonSheet
                key="season-sheet"
                pack={season.pack!}
                type={seasonDoc.type}
                point={seasonDoc.point}
                pos={onPlayerMap ? state.position : null}
                today={today}
                onBump={(d) => today && countStore.bump(state.mode, d, today.limit)}
                onClose={() => setDoc(null)}
              />
            ) : null}
          </AnimatePresence>
        </main>
      </div>

      <SettingsSheet
        open={settings}
        set={set}
        data={data}
        mock={mockHandle.current !== null}
        onClose={() => setSettings(false)}
      />
    </div>
  );
}
