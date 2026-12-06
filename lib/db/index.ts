import { getDb as openDb } from "./connection";
import { seedIfEmpty } from "./seed";

let seeded = false;

export function getDb() {
  const db = openDb();
  if (!seeded) {
    seeded = true;
    seedIfEmpty();
  }
  return db;
}
