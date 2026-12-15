"use client";

import { formatWorkItems, totalWorkHours, type WorkItem } from "../lib/attendance";

export type WorkItemDraft = { item: string; hours: string };

export function emptyWorkItem(): WorkItemDraft {
  return { item: "", hours: "" };
}

export function draftsFromItems(items: WorkItem[]): WorkItemDraft[] {
  if (!items.length) return [emptyWorkItem()];
  return items.map((entry) => ({ item: entry.item, hours: String(entry.hours) }));
}

export default function WorkItemsEditor({
  items,
  onChange,
  hoursLabel,
}: {
  items: WorkItemDraft[];
  onChange: (items: WorkItemDraft[]) => void;
  hoursLabel: string;
}) {
  const parsed = items
    .map((entry) => ({ item: entry.item.trim(), hours: Number(entry.hours) }))
    .filter((entry) => entry.item && Number.isFinite(entry.hours) && entry.hours > 0) as WorkItem[];
  const total = totalWorkHours(parsed);

  function update(index: number, field: keyof WorkItemDraft, value: string) {
    onChange(items.map((entry, current) => (current === index ? { ...entry, [field]: value } : entry)));
  }

  return (
    <div className="work-items">
      <div className="work-items-heading">
        <span>作業項目</span>
        <strong>合計 {total || 0}時間</strong>
      </div>
      {items.map((entry, index) => (
        <div className="work-item-row" key={`work-item-${index}`}>
          <label>
            作業 {index + 1}
            <input
              value={entry.item}
              onChange={(event) => update(index, "item", event.target.value)}
              placeholder="例：○○現場 修理"
              maxLength={80}
            />
          </label>
          <label>
            {hoursLabel}
            <input
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              value={entry.hours}
              onChange={(event) => update(index, "hours", event.target.value)}
              placeholder="3"
            />
          </label>
          {items.length > 1 ? (
            <button type="button" className="work-item-remove" onClick={() => onChange(items.filter((_, current) => current !== index))} aria-label={`作業 ${index + 1} を削除`}>
              削除
            </button>
          ) : <span className="work-item-spacer" />}
        </div>
      ))}
      <div className="work-items-actions">
        <button type="button" className="ghost-button" onClick={() => onChange([...items, emptyWorkItem()])} disabled={items.length >= 20}>
          作業を追加
        </button>
        {parsed.length ? <small>{formatWorkItems(parsed)}</small> : <small>項目名と時間を入れてください。単価は入力しません。</small>}
      </div>
    </div>
  );
}
