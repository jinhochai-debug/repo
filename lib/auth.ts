"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { members, sessions } from "./db/schema";
import { INITIAL_PASSWORD, verifyPassword } from "./password";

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
  const expires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  db.insert(sessions).values({ id, memberId: member.id, expiresAt: expires }).run();
  const jar = await cookies();
  jar.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", expires: new Date(expires) });
  redirect(password === INITIAL_PASSWORD ? "/account?first=1" : "/");
}

export async function logout() {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (id) getDb().delete(sessions).where(eq(sessions.id, id)).run();
  jar.delete(COOKIE);
  redirect("/login");
}
