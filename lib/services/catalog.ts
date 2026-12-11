import { asc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { categories, members, memberSkillTags, skillTags } from "../db/schema";

export function listMembers() {
  return getDb().select().from(members).orderBy(asc(members.name)).all();
}

export const MEMBER_RANKS = ["부문대표", "파트너", "상무", "수석", "선임"] as const;
export type MemberRank = (typeof MEMBER_RANKS)[number];

export function memberRankName(name: string) {
  return MEMBER_RANKS.find((rank) => name === rank || name.startsWith(`${rank} `)) ?? null;
}

export function splitMemberName(name: string) {
  const rank = memberRankName(name);
  return { rank, given: rank ? name.slice(rank.length).trim() : name.trim() };
}

export function promotionRanks(current: MemberRank | null) {
  const floor = current ? MEMBER_RANKS.indexOf(current) : MEMBER_RANKS.length - 1;
  return MEMBER_RANKS.filter((rank, index) => rank !== "부문대표" && index <= floor);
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
