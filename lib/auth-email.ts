import nodemailer from "nodemailer";
import { APP_NAME } from "./app-brand";

type ActionPurpose = "activate" | "reset";

function getMailSettings() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM_EMAIL || user;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !user || !password || !from || !Number.isInteger(port)) return null;
  return { host, user, password, from, port, secure: process.env.SMTP_SECURE === "true" || port === 465 };
}

export function isEmailDeliveryConfigured() {
  return getMailSettings() !== null;
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export async function sendPasswordActionEmail(email: string, token: string, purpose: ActionPurpose) {
  const settings = getMailSettings();
  if (!settings) throw new Error("Email delivery is not configured. Add SMTP settings to the app environment.");

  const deploymentHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const baseUrl = process.env.APP_BASE_URL || (deploymentHost ? `https://${deploymentHost}` : "http://localhost:3000");
  const actionUrl = new URL("/set-password", baseUrl);
  actionUrl.searchParams.set("token", token);
  actionUrl.searchParams.set("purpose", purpose);
  const link = actionUrl.toString();
  const safeLink = escapeHtml(link);
  const isActivation = purpose === "activate";
  const subject = isActivation ? `Set up your ${APP_NAME} account` : `Reset your ${APP_NAME} password`;
  const heading = isActivation ? "Confirm your email and set a password" : "Reset your password";
  const instruction = isActivation
    ? "A CLG-NCR administrator created an attendance account for this email address. Use the link below to confirm the address and choose a password."
    : `We received a request to reset the password for your ${APP_NAME} account. Use the link below to choose a new password.`;
  const transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    auth: { user: settings.user, pass: settings.password },
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 20000
  });

  await transporter.sendMail({
    from: { name: process.env.SMTP_FROM_NAME || APP_NAME, address: settings.from },
    to: email,
    subject,
    text: `${heading}\n\n${instruction}\n\n${link}\n\nThis one-time link expires in 30 minutes. If you did not request it, ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;color:#172337;line-height:1.6;max-width:560px;margin:24px auto;padding:28px;border:1px solid #e4e9f0;border-radius:12px"><p style="font-size:12px;letter-spacing:1.5px;color:#4774c9;font-weight:bold">${APP_NAME}</p><h1 style="font-size:22px">${heading}</h1><p>${instruction}</p><p style="margin:28px 0"><a href="${safeLink}" style="display:inline-block;background:#4774c9;color:#fff;text-decoration:none;padding:12px 20px;border-radius:7px;font-weight:bold">${isActivation ? "Confirm email and set password" : "Reset password"}</a></p><p style="font-size:13px;color:#63718a">This one-time link expires in 30 minutes. If you did not request it, ignore this email.</p></div>`
  });
}
