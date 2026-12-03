import { spawn } from "child_process";

// Strips CR/LF so values can never inject extra RFC 5322 headers.
const sanitize = (s: string) => s.replace(/[\r\n]/g, "");

export function sendPasswordResetEmail(to: string, resetUrl: string): Promise<boolean> {
  const sendmail = process.env.SENDMAIL_PATH ?? "/usr/sbin/sendmail";
  const from = sanitize(process.env.MAIL_FROM ?? "Ma Mangatheque <no-reply@localhost>");
  to = sanitize(to);
  resetUrl = sanitize(resetUrl);
  const message = [
    `From: ${from}`,
    `To: ${to}`,
    "Subject: Reinitialisation de votre mot de passe - Ma Mangatheque",
    "Content-Type: text/plain; charset=utf-8",
    "",
    "Bonjour,",
    "",
    "Une demande de reinitialisation de mot de passe a ete faite pour votre compte Ma Mangatheque.",
    "Ouvrez ce lien dans l'heure qui suit :",
    "",
    resetUrl,
    "",
    "Si vous n'etes pas a l'origine de cette demande, ignorez cet e-mail.",
  ].join("\r\n");
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    const child = spawn(sendmail, ["-t", "-i"]);
    child.on("error", () => done(false));
    child.on("close", (code) => done(code === 0));
    child.stdin.on("error", () => done(false));
    child.stdin.write(message);
    child.stdin.end();
  });
}
