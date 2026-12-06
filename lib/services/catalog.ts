import { asc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { categories, members, memberSkillTags, skillTags } from "../db/schema";

export function listMembers() {
  return getDb().select().from(members).orderBy(asc(members.name)).all();
}

const MEMBER_RANKS = ["부문대표", "파트너", "상무", "수석", "선임"] as const;

export function memberRankName(name: string) {
  return MEMBER_RANKS.find((rank) => name.startsWith(rank)) ?? null;
}

function memberRank(name: string) {
  const rank = memberRankName(name);
  return rank ? MEMBER_RANKS.indexOf(rank) : MEMBER_RANKS.length;
}

export function canViewMemberCalendar(viewer: { id: string; role: string; name: string }, target: { id: string; name: string }) {
  if (viewer.id === target.id) return true;
  if (viewer.role === "manager" || memberRankName(viewer.name) === "부문대표") return true;
  const viewerRank = memberRankName(viewer.name);
  const targetRank = memberRankName(target.name);
  return (viewerRank === "파트너" || viewerRank === "상무") && (targetRank === "수석" || targetRank === "선임");
}

export function listActiveMembers() {
  return listMembers()
    .filter((member) => member.active)
    .sort((a, b) => memberRank(a.name) - memberRank(b.name) || a.name.localeCompare(b.name, "ko"));
}

export function listCategories() {
  return getDb().select().from(categories).orderBy(asc(categories.name)).all();
}

export function listTags() {
  return getDb().select().from(skillTags).orderBy(asc(skillTags.name)).all();
}

export function memberTagMap() {
  const rows = getDb().select().from(memberSkillTags).all();
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const list = map.get(row.memberId) ?? [];
    list.push(row.tagId);
    map.set(row.memberId, list);
  }
  return map;
}

export function getMember(id: string) {
  return getDb().select().from(members).where(eq(members.id, id)).get();
}
