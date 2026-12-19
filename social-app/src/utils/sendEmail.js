const nodemailer = require('nodemailer');

// If SMTP is not configured, print the email in the console (handy for development / demo)
const sendEmail = async ({ to, subject, text }) => {
  if (!process.env.SMTP_HOST) {
    console.log('\n----- EMAIL (console mode) -----');
    console.log(`To: ${to}\nSubject: ${subject}\n${text}`);
    console.log('--------------------------------\n');
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });

  await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject,
    text,
  });
};

module.exports = sendEmail;
