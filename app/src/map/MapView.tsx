// 地图这一块：Leaflet 实例、标注、外框、自己与轨迹，以及跟着地图走的卡片。
//
// 单独成一个组件，是为了让 App 的其它界面不跟地图绑在一起：
// 地图这边出错时，错误边界只换掉这一块，预设、筛选、楼层、状态栏都还在。

import { useCallback, useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from "react";
import { AnimatePresence } from "motion/react";
import type { Annotation } from "../data/annotations";
import { GROUND, layerOfPoint } from "../data/floors";
import type { Translations } from "../data/loader";
import type { MapMeta } from "../data/mapsMeta";
import type { ClusterIconMode } from "../prefs";
import type { Position, TrailPoint } from "../types";
import { mmss } from "../util";
import type { ClusterHover } from "./annotationsLayer";
import { useLeaflet } from "./useMapData";
import { AnnotationCard } from "../components/map-cards/AnnotationCard";
import { ClusterCard } from "../components/map-cards/ClusterCard";

export interface MapControlsHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
}

export interface MapViewProps {
  meta: MapMeta | null;
  style: "svg" | "tile";
  zh: Translations | null;
  /** 当前楼层；-1 是地面；「全部」时底图仍画地面层。 */
  layer: number | "all";
  visible: Annotation[];
  clusterIcon: ClusterIconMode;
  tileBrightness: number;
  position: Position | null;
  trail: TrailPoint[];
  trailOn: boolean;
  stale: boolean;
  ageSeconds: number | null;
  onSeason?: (a: Annotation | null) => void;
  controlsRef?: MutableRefObject<MapControlsHandle | null>;
}

export function MapView(props: MapViewProps) {
  const {
    meta,
    style,
    zh,
    layer,
    visible,
    clusterIcon,
    tileBrightness,
    position,
    trail,
    trailOn,
    stale,
    ageSeconds,
    onSeason,
    controlsRef,
  } = props;

  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [picked, setPicked] = useState<{ a: Annotation; x: number; y: number } | null>(null);
  const [hover, setHover] = useState<ClusterHover | null>(null);

  const seasonRef = useRef(onSeason);
  seasonRef.current = onSeason;
  const onPick = useCallback((a: Annotation | null) => {
    seasonRef.current?.(a?.season ? a : null);
    if (a?.season) {
      setPicked(null);
      return;
    }
    setPicked((prev) => (a === null || prev?.a.key === a.key ? null : { a, x: 0, y: 0 }));
  }, []);
  const onHover = useCallback((h: ClusterHover | null) => setHover(h), []);

  const map = useLeaflet({ container, meta, style, zh, onPick, onHover });
  const controller = map.controller;

  // 暴露缩放和适应窗口能力给右下角控件
  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      zoomIn: () => controller?.map?.zoomIn(0.5, { animate: true }),
      zoomOut: () => controller?.map?.zoomOut(0.5, { animate: true }),
      fit: () => controller?.fit(),
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controller, map.version, controlsRef]);

  // 左侧停靠栏展开 / 收起或窗口尺寸变化时，及时让 Leaflet 重算可视区域，地图铺满不留白
  useEffect(() => {
    if (!container || !controller?.map) return;
    const m = controller.map;
    const ro = new ResizeObserver(() => {
      m.invalidateSize({ animate: false, pan: false });
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [container, controller, map.version]);

  // 换图后收起卡片
  useEffect(() => {
    setPicked(null);
    setHover(null);
  }, [meta?.key]);

  // 卡片位置跟着地图走
  useEffect(() => {
    const m = controller?.map;
    if (!m || !picked) return;
    const update = () => {
      const p = m.latLngToContainerPoint([picked.a.z, picked.a.x]);
      setPicked((prev) => (prev ? { ...prev, x: p.x, y: p.y } : prev));
    };
    update();
    m.on("move zoom", update);
    return () => {
      m.off("move zoom", update);
    };
  }, [controller, map.version, picked?.a.key]);

  // 楼层：底图跟着选的那一层；「全部」时底图仍画地面层
  useEffect(() => {
    controller?.setLayer(layer === "all" ? GROUND : layer);
  }, [controller, map.version, layer, meta?.key]);

  // 标注与外框
  useEffect(() => {
    const m = controller?.map;
    const annotations = controller?.annotations;
    if (!m || !annotations) return;
    const draw = () => {
      setHover(null);
      annotations.render(visible, m.getZoom(), controller?.fitZoom() ?? m.getZoom(), clusterIcon);
    };
    draw();
    controller?.outlines?.render(visible);
    m.on("zoomend", draw);
    m.on("moveend", draw);
    return () => {
      m.off("zoomend", draw);
      m.off("moveend", draw);
    };
  }, [controller, map.version, visible, clusterIcon]);

  const posOnLayer =
    position && (layer === "all" || layerOfPoint(meta?.layers, position) === layer) ? position : null;

  useEffect(() => {
    controller?.player?.update(
      meta,
      posOnLayer,
      posOnLayer ? trail : [],
      trailOn,
      stale ? "stale" : "normal",
      stale && ageSeconds !== null ? mmss(ageSeconds) : null,
    );
  }, [controller, map.version, meta, posOnLayer, trail, trailOn, stale, ageSeconds]);

  return (
    <>
      <div
        className="map"
        ref={setContainer}
        style={
          {
            "--otm-tile-brightness": tileBrightness,
            "--otm-level-brightness": tileBrightness + 0.12,
          } as CSSProperties
        }
      />
      <AnimatePresence>
        {picked ? (
          <AnnotationCard
            key={picked.a.key}
            a={picked.a}
            pos={position}
            x={picked.x}
            y={picked.y}
            maxW={container?.clientWidth ?? window.innerWidth}
            maxH={container?.clientHeight ?? window.innerHeight}
            onClose={() => setPicked(null)}
          />
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {hover ? (
          <ClusterCard
            key="cluster-hover"
            hover={hover}
            maxW={container?.clientWidth ?? window.innerWidth}
            maxH={container?.clientHeight ?? window.innerHeight}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
