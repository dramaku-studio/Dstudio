import { randomBytes, createHash } from "node:crypto";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
const digest = (value) => createHash("sha256").update(value).digest("hex");
export function productionAccounts(path) {
  async function records() {
    try {
      return JSON.parse(await readFile(path, "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
  }
  async function save(rows) {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const tmp = path + "." + randomBytes(8).toString("hex");
    await writeFile(tmp, JSON.stringify(rows), { mode: 0o600, flag: "wx" });
    await rename(tmp, path);
  }
  return {
    async list() {
      return (await records()).filter(row => !row.revoked).map(({ id, label }) => ({ id, label }));
    },
    async revoke(id) {
      const rows = await records();
      const next = rows.filter((row) => row.id !== id);
      if (next.length === rows.length)
        throw Object.assign(Error("ACCOUNT_NOT_FOUND"), {
          code: "ACCOUNT_NOT_FOUND",
          status: 404,
        });
      const row = rows.find(item => item.id === id);
      if (row.googleSubject) { row.revoked = true; await save(rows); }
      else await save(next);
    },
    async google({subject, email, intent, legacyCode}) {
      const rows = await records();
      let account = rows.find(row => row.googleSubject === subject);
      const reject = code => { throw Object.assign(Error(code), {code}); };
      if (account?.revoked) reject('revoked');
      if (legacyCode) {
        const legacy = rows.find(row => row.digest === digest(legacyCode) && !row.googleSubject);
        if (!legacy || account || intent !== 'signup') reject('link_failed');
        account = legacy;
        delete account.digest;
      }
      if (!account) {
        if (intent !== 'signup') reject('signup_required');
        account = {id:randomBytes(12).toString('hex')};
        rows.push(account);
      }
      if (account.googleSubject !== subject || account.label !== email) {
        account.googleSubject = subject;
        account.label = email;
        await save(rows);
      }
      return account.id;
    }
  };
}
