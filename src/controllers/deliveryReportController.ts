import { Request, Response } from "express";
import { Types } from "mongoose";
import { EmailMessage } from "../models/emailMessage";
import { WhatsAppMessage } from "../models/WhatsAppMessage";
import { SmsMessage } from "../models/smsMessage";
import { Guest } from "../models/guestmodel";
import { RSVP } from "../models/rsvpmodel";

/**
 * GET /guest/delivery-report/:eventId?channels=email,sms,whatsapp
 *
 * One delivery report across channels. Each row is one message; `outcome`
 * groups the channel-specific statuses so they can be compared:
 *   delivered — delivered (WhatsApp "read" and email "opened" count here too)
 *   failed    — failed, undelivered, bounced, rejected, spam complaint,
 *               not on WhatsApp
 *   pending   — accepted/sent but no delivery report yet
 */

type Channel = "email" | "sms" | "whatsapp";
const CHANNELS: Channel[] = ["email", "sms", "whatsapp"];
const MAX_PER_CHANNEL = 5000;
/** Emails to SoftInvites staff (alerts, summaries) and contact-form mail are not guest messages. */
const NON_GUEST_EMAIL_TYPES = /admin|^contact-/i;

type Row = {
  id: string;
  channel: Channel;
  guestName: string;
  recipient: string;
  message: string;
  status: string;
  outcome: "delivered" | "failed" | "pending";
  reason: string;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  failedAt: Date | null;
  note: string;
};

const phoneTail = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);
const FAILED = new Set(["failed", "undelivered", "bounced", "rejected", "complained", "not_on_whatsapp"]);
const outcomeOf = (status: string): Row["outcome"] =>
  FAILED.has(status) ? "failed" : status === "delivered" || status === "read" ? "delivered" : "pending";

const emailStatus = (m: any): string => {
  const d = String(m.deliveryStatus || "");
  if (["bounced", "rejected", "complained", "delivered"].includes(d)) return d;
  if (m.status === "failed" || d === "failed") return "failed";
  if (m.status === "sent" || d === "accepted") return "sent";
  return "pending";
};

const MESSAGE_TYPE_LABEL: Record<string, string> = {
  "qr-pass": "QR pass (Send SMS)",
  "whatsapp-fallback": "Backup for failed WhatsApp",
};
const smsLabel = (type?: string | null) =>
  !type
    ? ""
    : MESSAGE_TYPE_LABEL[type] ||
      (type.startsWith("scheduled-") ? `Scheduled ${type.slice(10)}` : type);

export const getDeliveryReport = async (req: Request, res: Response) => {
  try {
    const { eventId } = req.params;
    if (!eventId || !Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({ message: "Valid event ID is required" });
    }
    const requested = String(req.query.channels || "")
      .split(",")
      .map((c) => c.trim().toLowerCase())
      .filter((c): c is Channel => (CHANNELS as string[]).includes(c));
    const channels: Channel[] = requested.length ? [...new Set(requested)] : CHANNELS;
    const want = (c: Channel) => channels.includes(c);
    const eid = new Types.ObjectId(eventId);

    const [emails, smses, whatsapps] = await Promise.all([
      want("email")
        ? EmailMessage.find({ eventId: eid, messageType: { $not: NON_GUEST_EMAIL_TYPES } })
            .sort({ createdAt: -1 })
            .limit(MAX_PER_CHANNEL)
            .select({
              guestEmail: 1, subject: 1, messageType: 1, status: 1, deliveryStatus: 1,
              failureReason: 1, sentAt: 1, deliveredAt: 1, bouncedAt: 1, lastEventAt: 1,
              createdAt: 1, rsvpId: 1, openCount: 1, lastOpenAt: 1,
            })
            .lean()
        : Promise.resolve([]),
      want("sms")
        ? SmsMessage.find({ eventId: eid }).sort({ createdAt: -1 }).limit(MAX_PER_CHANNEL).lean()
        : Promise.resolve([]),
      want("whatsapp")
        ? WhatsAppMessage.find({ eventId: eid }).sort({ sentAt: -1 }).limit(MAX_PER_CHANNEL).lean()
        : Promise.resolve([]),
    ]) as [any[], any[], any[]];

    // Names: by record id first, then by email / phone within this event.
    const ids = new Set<string>();
    [...emails, ...smses, ...whatsapps].forEach((m) => {
      if (m.rsvpId) ids.add(String(m.rsvpId));
      if (m.guestId) ids.add(String(m.guestId));
    });
    const needContacts = smses.some((m) => !m.rsvpId && !m.guestId) || emails.length > 0;
    const [rsvpsById, guestsById, eventGuests, eventRsvps] = await Promise.all([
      ids.size ? RSVP.find({ _id: { $in: [...ids] } }).select("guestName").lean() : [],
      ids.size ? Guest.find({ _id: { $in: [...ids] } }).select("fullname").lean() : [],
      needContacts ? Guest.find({ eventId: eid }).select("fullname email phone").lean() : [],
      needContacts ? RSVP.find({ eventId: eid }).select("guestName email phone").lean() : [],
    ]) as [any[], any[], any[], any[]];
    const nameById = new Map<string, string>();
    guestsById.forEach((g) => nameById.set(String(g._id), g.fullname));
    rsvpsById.forEach((r) => nameById.set(String(r._id), r.guestName));
    const nameByEmail = new Map<string, string>();
    const nameByPhone = new Map<string, string>();
    [...eventRsvps.map((r) => [r.guestName, r.email, r.phone]), ...eventGuests.map((g) => [g.fullname, g.email, g.phone])].forEach(
      ([name, email, phone]) => {
        if (email && !nameByEmail.has(String(email).toLowerCase())) nameByEmail.set(String(email).toLowerCase(), name);
        const t = phoneTail(phone);
        if (t.length >= 7 && !nameByPhone.has(t)) nameByPhone.set(t, name);
      },
    );
    const nameFor = (m: any, contact?: string, kind?: "email" | "phone") =>
      nameById.get(String(m.rsvpId || "")) ||
      nameById.get(String(m.guestId || "")) ||
      (kind === "email" ? nameByEmail.get(String(contact || "").toLowerCase()) : undefined) ||
      (kind === "phone" ? nameByPhone.get(phoneTail(contact)) : undefined) ||
      "";

    const rows: Row[] = [];
    emails.forEach((m) => {
      const status = emailStatus(m);
      rows.push({
        id: String(m._id),
        channel: "email",
        guestName: nameFor(m, m.guestEmail, "email"),
        recipient: m.guestEmail || "",
        message: m.subject || m.messageType || "",
        status,
        outcome: outcomeOf(status),
        reason: m.failureReason || "",
        sentAt: m.sentAt || m.createdAt || null,
        deliveredAt: m.deliveredAt || null,
        readAt: (m.openCount || 0) > 0 ? m.lastOpenAt || null : null,
        failedAt: m.bouncedAt || (FAILED.has(status) ? m.lastEventAt || null : null),
        note: (m.openCount || 0) > 0 ? "Opened" : "",
      });
    });
    smses.forEach((m) => {
      const status = String(m.status || "queued");
      rows.push({
        id: String(m._id),
        channel: "sms",
        guestName: nameFor(m, m.to, "phone"),
        recipient: m.to || "",
        message: smsLabel(m.messageType),
        status,
        outcome: outcomeOf(status),
        reason: m.errorMessage || "",
        sentAt: m.sentAt || m.createdAt || null,
        deliveredAt: m.deliveredAt || null,
        readAt: null,
        failedAt: m.failedAt || null,
        note: m.provider ? `via ${m.provider}` : "",
      });
    });
    whatsapps.forEach((m) => {
      const status = String(m.status || "queued");
      const notes: string[] = [];
      if (m.acknowledgedAt) notes.push("Acknowledged");
      if (m.smsFallbackStatus) notes.push(`SMS backup ${m.smsFallbackStatus}`);
      rows.push({
        id: String(m._id),
        channel: "whatsapp",
        guestName: nameFor(m, m.phoneNumber, "phone"),
        recipient: m.phoneNumber || "",
        message: m.templateName || "",
        status,
        outcome: outcomeOf(status),
        reason: m.errorMessage || "",
        sentAt: m.sentAt || m.createdAt || null,
        deliveredAt: m.deliveredAt || null,
        readAt: m.readAt || null,
        failedAt: FAILED.has(status) ? m.updatedAt || null : null,
        note: notes.join(" · "),
      });
    });

    rows.sort((a, b) => new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime());

    const stats: Record<string, { total: number; delivered: number; failed: number; pending: number }> = {};
    channels.forEach((c) => (stats[c] = { total: 0, delivered: 0, failed: 0, pending: 0 }));
    rows.forEach((r) => {
      stats[r.channel].total += 1;
      stats[r.channel][r.outcome] += 1;
    });
    const truncated = {
      email: emails.length >= MAX_PER_CHANNEL,
      sms: smses.length >= MAX_PER_CHANNEL,
      whatsapp: whatsapps.length >= MAX_PER_CHANNEL,
    };

    return res.json({ channels, stats, truncated, rows });
  } catch (error: any) {
    console.error("Delivery report error:", error);
    return res.status(500).json({ message: "Failed to build delivery report", error: error.message });
  }
};
