import mongoose from "mongoose";

// Mirror of src/models/smsMessage.ts so scheduled SMS are recorded (delivery
// report, Twilio status callbacks). strict:false keeps it tolerant of fields
// the main model adds later.
const smsMessageSchema = new mongoose.Schema(
  {
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
    rsvpId: { type: mongoose.Schema.Types.ObjectId, ref: "RSVP", default: null },
    guestId: { type: mongoose.Schema.Types.ObjectId, ref: "Guest", default: null },
    messageType: { type: String, default: null },
    to: { type: String, required: true },
    status: { type: String, enum: ["queued", "sent", "delivered", "failed"], default: "queued" },
    providerMessageId: { type: String, default: null },
    provider: { type: String, default: null },
    errorMessage: { type: String, default: null },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
  },
  { timestamps: true, strict: false },
);

export const SmsMessage =
  (mongoose.models.SmsMessage as mongoose.Model<any>) || mongoose.model("SmsMessage", smsMessageSchema);
