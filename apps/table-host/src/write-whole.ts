// A file is written whole or not at all (D-489): a table switched off in the middle keeps the file it had.
import { randomBytes } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";

/** Write `data` beside `file`, make sure it is on the disk, and only then put it in the file's place. */
export async function writeWhole(file: string, data: string, mode = 0o666): Promise<void> {
  const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    const f = await open(tmp, "wx", mode);
    try {
      await f.writeFile(data);
      await f.sync();
    } finally {
      await f.close();
    }
    await rename(tmp, file);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}
