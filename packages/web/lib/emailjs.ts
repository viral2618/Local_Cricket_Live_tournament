import emailjs from '@emailjs/browser';

export async function sendVerificationEmail(toEmail: string, verifyUrl: string) {
  await emailjs.send(
    process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID!,
    process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID!,
    { to_email: toEmail, verify_url: verifyUrl },
    process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY!
  );
}
