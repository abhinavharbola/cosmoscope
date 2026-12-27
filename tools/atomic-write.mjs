import { writeFile, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";

export async function atomicWrite(file, bytes) {
  const temp = file + "." + randomUUID() + ".part";
  try {
    await writeFile(temp, bytes, { flag: "wx" });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}
