import { CheckSquare, Laptop, Plus, Square, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { parseUploadedFile, type WrappedSnapshot } from '@ai-token-wrapped/core';
import { COPY, formatCount, formatSourceLabel, formatTokens, type Lang } from '../lib/i18n';
import { THEMES, type ThemeId } from '../lib/themes';

export interface LoadedDeviceItem {
  id: string;
  snapshot: WrappedSnapshot;
  enabled: boolean;
  label: string;
  tokens: number;
  requests: number;
  sources: string[];
}

interface DeviceManagerDrawerProps {
  open: boolean;
  onClose: () => void;
  items: LoadedDeviceItem[];
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onAddSnapshots: (snaps: WrappedSnapshot[]) => { added: number; skipped: number };
  themeId: ThemeId;
  lang: Lang;
}

export function DeviceManagerDrawer({
  open,
  onClose,
  items,
  onToggle,
  onRemove,
  onAddSnapshots,
  themeId,
  lang,
}: DeviceManagerDrawerProps) {
  const t = COPY[lang];
  const isDark = THEMES[themeId].isDark;
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!open) return null;

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const parsed: WrappedSnapshot[] = [];
    const errors: string[] = [];

    for (const file of Array.from(fileList)) {
      try {
        const text = await file.text();
        const res = parseUploadedFile(file.name, text);
        parsed.push(res.snapshot);
      } catch (e) {
        errors.push(`${file.name}: ${e instanceof Error ? e.message : 'error'}`);
      }
    }

    if (parsed.length > 0) {
      const { added, skipped } = onAddSnapshots(parsed);
      if (added > 0) {
        setNotice({
          kind: 'ok',
          text:
            skipped > 0
              ? `${t.drawerMergedOk} (+${added}, ${t.drawerDupSkip}: ${skipped})`
              : `${t.drawerMergedOk} (+${added})`,
        });
      } else if (skipped > 0) {
        setNotice({ kind: 'ok', text: t.drawerDupSkip });
      }
    } else if (errors.length > 0) {
      setNotice({ kind: 'err', text: `${t.drawerError}: ${errors[0]}` });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm">
      <div
        className={`w-full max-w-md h-full flex flex-col p-6 overflow-y-auto shadow-2xl ${
          isDark ? 'bg-[#0c0f19] text-zinc-100 border-l border-white/10' : 'bg-white text-slate-900 border-l border-slate-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-current/10">
          <div className="flex items-center gap-2">
            <Laptop className="w-5 h-5" style={{ color: THEMES[themeId].accentHex }} />
            <h3 className="font-display font-bold text-lg">{t.drawerTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-current/10 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs opacity-70 mt-3 leading-relaxed">{t.drawerSub}</p>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`mt-4 p-5 rounded-2xl border-2 border-dashed text-center cursor-pointer transition ${
            dragging
              ? 'border-violet-400 bg-violet-500/10'
              : isDark
                ? 'border-white/15 hover:border-white/35 bg-white/[0.02]'
                : 'border-slate-300 hover:border-slate-500 bg-slate-50'
          }`}
        >
          <Upload className="w-6 h-6 mx-auto opacity-70 mb-2" />
          <div className="text-xs font-semibold flex items-center justify-center gap-1">
            <Plus className="w-3.5 h-3.5" />
            <span>{t.drawerAdd}</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".json,.jsonl,.csv"
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {notice && (
          <div
            className={`mt-3 px-3.5 py-2.5 rounded-xl text-xs font-mono-tech ${
              notice.kind === 'ok'
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Device List */}
        <div className="mt-5 space-y-2.5 flex-1">
          {items.length === 0 ? (
            <div className="text-xs opacity-50 text-center py-8">{t.drawerEmpty}</div>
          ) : (
            items.map((item) => {
              const canDisable = items.filter((x) => x.enabled).length > 1 || !item.enabled;
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 transition ${
                    item.enabled
                      ? isDark
                        ? 'bg-white/[0.05] border-white/15'
                        : 'bg-slate-50 border-slate-300'
                      : 'opacity-45 border-current/10'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!canDisable}
                    onClick={() => onToggle(item.id)}
                    className="mt-0.5 cursor-pointer disabled:opacity-40"
                    title={lang === 'zh' ? '切换启用/禁用' : 'Toggle device'}
                  >
                    {item.enabled ? (
                      <CheckSquare className="w-4 h-4" style={{ color: THEMES[themeId].accentHex }} />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold truncate">{item.label}</div>
                    <div className="text-xs font-mono-tech opacity-75 mt-0.5">
                      {formatTokens(item.tokens)} tokens · {formatCount(item.requests)}{' '}
                      {lang === 'zh' ? '次调用' : 'reqs'}
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {item.sources.map((s) => (
                        <span
                          key={s}
                          className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-current/10"
                        >
                          {formatSourceLabel(s)}
                        </span>
                      ))}
                    </div>
                  </div>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      className="p-1.5 rounded-lg hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                      aria-label="Remove"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
