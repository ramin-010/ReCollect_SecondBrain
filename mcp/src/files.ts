// Files written whole (review F12, 12-04): to a temporary file, then renamed over, so a reader never sees half of one.
// Windows refuses a rename for a moment while another process has the file open: tried again three times 20 ms apart,
// then written in place (a torn file is skipped by every reader; losing the write is worse).
import { renameSync, rmSync, writeFileSync } from 'node:fs';

const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES']);
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function writeWhole(file: string, text: string): void {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, text);
    for (let i = 0; ; i++) {
        try {
            renameSync(tmp, file);
            return;
        } catch (err) {
            const code = (err as NodeJS.ErrnoException).code ?? '';
            if (BUSY.has(code) && i < 3) {
                pause(20);
                continue;
            }
            rmSync(tmp, { force: true });
            if (!BUSY.has(code)) throw err;
            writeFileSync(file, text);
            return;
        }
    }
}
