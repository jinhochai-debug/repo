import { randomUUID } from "crypto";
import nodemailer from "nodemailer";
import { notifications } from "./db/schema";

export type NoticeKind = "meeting_invite" | "meeting_scheduled" | "meeting_reopened" | "meeting_cancelled";

export type Notice = {
  recipientId: string;
  email: string | null;
  kind: NoticeKind;
  title: string;
  body: string;
  href: string;
};

export function insertNotices(
  tx: { insert: (table: typeof notifications) => { values: (value: typeof notifications.$inferInsert) => { run: () => void } } },
  rows: Notice[],
  createdAt = new Date().toISOString(),
) {
  for (const row of rows) {
    tx.insert(notifications)
      .values({
        id: randomUUID(),
        recipientId: row.recipientId,
        kind: row.kind,
        title: row.title,
        body: row.body,
        href: row.href,
        createdAt,
        readAt: null,
      })
      .run();
  }
}

export async function deliverEmail(rows: Notice[]) {
  if (!process.env.SMTP_HOST) return;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "1",
    auth:
      process.env.SMTP_USER && process.env.SMTP_PASS
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
  });
  const from = process.env.SMTP_FROM ?? "load@localhost";
  for (const row of rows) {
    if (!row.email) continue;
    await transporter.sendMail({
      from,
      to: row.email,
      subject: row.title,
      text: `${row.body}\n${row.href}`,
    });
  }
}
