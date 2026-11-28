// 设置 -> 数据：赛季包导入/还原、上游缓存状态、假数据倍速。

import { ExternalLink, RefreshCw, RotateCcw, Trash2, Upload } from "lucide-react";
import type { DataBundle } from "../../data/loader";
import { dataStore } from "../../data/loader";
import { seasonStore, useSeason } from "../../data/season/store";
import { mockHandle } from "../../events/mock";
import { prefsStore, usePrefs } from "../../prefs";
import { openExternal } from "../season/SeasonSheet";
import { Button } from "../ui/Button";
import { Slider } from "../ui/Slider";

function SeasonSection() {
  const season = useSeason();
  const pack = season.pack;

  return (
    <section>
      <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">赛季文件</div>
      <div className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.065] bg-white/[0.03]">
        <div className="kv flex h-11 items-center gap-3 px-4 text-[13.5px]">
          <span className="text-ink-muted">赛季包</span>
          <b className={pack ? "good font-semibold text-ok" : "font-medium text-ink-dim"}>
            {pack ? (season.origin === "imported" ? "换过的" : "自带") : "没有"}
          </b>
          {pack ? <span className="text-ink/85">{pack.season.name}</span> : null}
        </div>

        {season.error ? (
          <div className="kv flex h-10 items-center px-4 text-xs">
            <span className="bad text-danger">{season.error}</span>
          </div>
        ) : null}

        {pack ? (
          <div className="kv flex h-11 items-center gap-3 px-4 text-[13px]">
            <span className="text-ink-muted">署名</span>
            <a
              className="link inline-flex items-center gap-1 text-[#7a94ff] hover:underline"
              href={pack.source.url}
              onClick={(e) => {
                e.preventDefault();
                openExternal(pack.source.url);
              }}
            >
              <span>位置与照片：{pack.source.name}</span>
              <ExternalLink className="h-3 w-3 opacity-75" />
            </a>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.06] px-3 text-[13px] font-medium text-ink transition-colors hover:border-white/[0.16] hover:bg-white/[0.11] active:scale-[0.97]">
            <Upload className="h-3.5 w-3.5 text-ink-muted" />
            <span>换一个文件</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                await seasonStore.importText(await f.text());
              }}
            />
          </label>

          {season.origin === "imported" ? (
            <Button variant="subtle" size="md" onClick={() => seasonStore.restore()}>
              <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
              <span>用自带的</span>
            </Button>
          ) : null}

          {pack ? (
            <Button variant="danger" size="md" onClick={() => seasonStore.remove()}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>移除</span>
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function MockSpeedSection() {
  const prefs = usePrefs();
  return (
    <section>
      <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">假数据</div>
      <div className="rounded-xl border border-white/[0.06] bg-white/[0.03]">
        <div className="row flex h-12 items-center justify-between px-4 text-[13.5px]">
          <span>回放倍速</span>
          <span className="r flex items-center gap-3">
            <Slider
              value={prefs.mockSpeed}
              min={1}
              max={20}
              step={1}
              ariaLabel="回放倍速"
              onValueChange={(v) => {
                prefsStore.update((p) => ({ ...p, mockSpeed: v }));
                mockHandle.current?.setSpeed(v);
              }}
            />
            <span className="val good w-11 text-right text-xs font-semibold tabular-nums text-ok">
              {prefs.mockSpeed}×
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}

export function DataPanel({ data, mock }: { data: DataBundle; mock: boolean }) {
  const rows = [
    { key: "mapsMeta", label: "地图配置" },
    { key: "maps", label: "标注数据" },
    { key: "mapsZh", label: "中文翻译" },
  ];

  return (
    <div className="space-y-5 pr-4">
      <SeasonSection />

      <section>
        <div className="h mb-2 text-[11px] font-semibold tracking-wider text-ink-dim">上游数据</div>
        <div className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.065] bg-white/[0.03]">
          {rows.map((r) => {
            const s = data.status[r.key];
            const age = s?.cachedAt ? Math.round((Date.now() - s.cachedAt) / 60000) : null;
            return (
              <div className="kv flex h-11 items-center gap-3 px-4 text-[13.5px]" key={r.key}>
                <span className="w-20 text-ink-muted">{r.label}</span>
                <b className={s && !s.ok ? "bad font-semibold text-danger" : "good font-semibold text-ok"}>
                  {s ? (s.ok ? "已更新" : data.status[r.key]?.cachedAt ? "用缓存" : "失败") : "未加载"}
                </b>
                {age !== null ? (
                  <span className="text-xs tabular-nums text-ink-dim">{age < 1 ? "刚刚" : `${age} 分钟前`}</span>
                ) : null}
                {s?.error ? <span className="bad ml-auto truncate text-xs text-danger">{s.error}</span> : null}
              </div>
            );
          })}
          <div className="px-4 py-3">
            <Button variant="subtle" size="md" onClick={() => dataStore.refreshAll()}>
              <RefreshCw className="h-3.5 w-3.5 text-ink-muted" />
              <span>重新获取</span>
            </Button>
          </div>
        </div>
      </section>

      {mock ? <MockSpeedSection /> : null}
    </div>
  );
}
