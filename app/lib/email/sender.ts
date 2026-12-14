export type PasswordResetEmail = {
  to: string;
  code: string;
  expiresMinutes: number;
};

export type EmailSender = {
  sendPasswordReset(email: PasswordResetEmail): Promise<void>;
};

export function createEmailSender(): EmailSender {
  return {
    async sendPasswordReset({ to, code, expiresMinutes }) {
      const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase() ?? "resend";

      if (provider !== "resend") {
        throw new Error("Unsupported email provider.");
      }

      const apiKey = process.env.RESEND_API_KEY;
      const from = process.env.EMAIL_FROM;
      if (!apiKey || !from) {
        throw new Error("Email delivery is not configured.");
      }

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject: "Ishtirak password reset verification code",
          html: passwordResetTemplate(code, expiresMinutes),
          text: `Your Ishtirak password reset code is ${code}. It expires in ${expiresMinutes} minutes. If you did not request this, ignore this email.`,
        }),
      });

      if (!response.ok) {
        throw new Error("Email provider rejected the request.");
      }
    },
  };
}

function passwordResetTemplate(code: string, expiresMinutes: number) {
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f3f6f3;font-family:Arial,Helvetica,sans-serif;color:#15251d">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border:1px solid #dce4de;border-radius:8px">
          <tr><td style="padding:28px;border-bottom:1px solid #edf1ee">
            <strong style="color:#126d47;letter-spacing:2px;font-size:14px">ISHTIRAK</strong>
          </td></tr>
          <tr><td style="padding:28px">
            <h1 style="margin:0 0 12px;font-size:24px;line-height:1.2">Password reset verification</h1>
            <p style="margin:0 0 20px;color:#637168;font-size:15px;line-height:1.6">Use this verification code to reset your Ishtirak staff password:</p>
            <div style="padding:18px 12px;border-radius:6px;background:#eef3ef;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:#126d47">${code}</div>
            <p style="margin:20px 0 0;color:#637168;font-size:13px;line-height:1.6">This code expires in ${expiresMinutes} minutes. If you did not request it, you can ignore this email.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}
