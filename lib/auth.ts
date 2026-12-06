"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { randomUUID } from "crypto";
import { and, eq, ne } from "drizzle-orm";
import { getDb } from "./db";
import { members, sessions } from "./db/schema";
import { INITIAL_PASSWORD, usesInitialPassword, verifyPassword } from "./password";

const COOKIE = "sched_session";

export async function getSessionMember() {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (!id) return null;
  const db = getDb();
  const session = db.select().from(sessions).where(eq(sessions.id, id)).get();
  if (!session || session.expiresAt < new Date().toISOString()) return null;
  const member = db.select().from(members).where(eq(members.id, session.memberId)).get();
  if (!member || !member.active) return null;
  return member;
}

export async function requireUser() {
  const member = await getSessionMember();
  if (!member) redirect("/login");
  if (usesInitialPassword(member.passwordHash)) redirect("/account?first=1");
  return member;
}

export async function requireManager() {
  const member = await requireUser();
  if (member.role !== "manager") redirect("/?error=manager");
  return member;
}

export async function login(form: FormData) {
  const name = String(form.get("name") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const db = getDb();
  const member = db.select().from(members).where(eq(members.name, name)).get();
  if (!member || !member.active || !verifyPassword(password, member.passwordHash)) {
    redirect("/login?error=1");
  }
  const id = randomUUID();
  const expires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  db.insert(sessions).values({ id, memberId: member.id, expiresAt: expires.toISOString() }).run();
  const jar = await cookies();
  jar.set(COOKIE, id, await sessionCookie(expires));
  redirect(password === INITIAL_PASSWORD ? "/account?first=1" : "/");
}

async function sessionCookie(expires: Date) {
  const headerList = await headers();
  const proto = headerList.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return { httpOnly: true, sameSite: "lax" as const, path: "/", expires, secure: proto === "https" };
}

export async function revokeOtherSessions(memberId: string) {
  const jar = await cookies();
  const current = jar.get(COOKIE)?.value;
  const db = getDb();
  if (!current) {
    db.delete(sessions).where(eq(sessions.memberId, memberId)).run();
    return;
  }
  db.delete(sessions).where(and(eq(sessions.memberId, memberId), ne(sessions.id, current))).run();
}

export async function logout() {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (id) getDb().delete(sessions).where(eq(sessions.id, id)).run();
  jar.delete({ name: COOKIE, path: "/" });
  redirect("/login");
}
