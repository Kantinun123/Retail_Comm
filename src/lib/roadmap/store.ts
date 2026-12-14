/* Project Timeline (client) — เรียก /api/roadmap */
import type { Idea, Item } from "./data";

export interface RoadmapData { year: number; items: (Item & { updatedAt?: string })[]; ideas: Idea[]; canEdit: boolean }

export async function fetchRoadmap(): Promise<RoadmapData> {
  const r = await fetch("/api/roadmap", { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error === "forbidden" ? "หน้านี้เปิดได้เฉพาะ Admin" : j.error ?? `โหลดไม่สำเร็จ (${r.status})`);
  return j as RoadmapData;
}
export async function roadmapAction(body: Record<string, unknown>): Promise<{ id?: string; voted?: boolean }> {
  const r = await fetch("/api/roadmap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error ?? `บันทึกไม่สำเร็จ (${r.status})`);
  return j;
}
