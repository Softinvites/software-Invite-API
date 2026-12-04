import { Schema, model, Document } from "mongoose";

interface EventDocument extends Document {
  name: string;
  date: string;
  /** Optional free-text start time, e.g. "6:00 PM". */
  time?: string | null;
  location: string;
  description: string;
  iv: string;
  rsvpMessage?: string;
  rsvpBgColor?: string;
  rsvpAccentColor?: string;
  emailSenderMode?: "softinvites" | "event" | "custom";
  emailSenderName?: string;
  smsFallbackEnabled?: boolean;
  /** SMS backup when WhatsApp fails is on unless this is true. */
  smsFallbackDisabled?: boolean;
  rsvpFormSettings?: Record<string, any>;
  servicePackage?: "invitation-only" | "one-time-rsvp" | "standard-rsvp" | "full-rsvp";
  messageCycle?: number;
  channelConfig?: {
    email?: {
      enabled?: boolean;
      required?: boolean;
      replyTo?: string;
      trackingEnabled?: boolean;
    };
    whatsapp?: {
      enabled?: boolean;
      businessAccountId?: string;
      apiKey?: string;
      optInRequired?: boolean;
    };
    bulkSms?: {
      enabled?: boolean;
      provider?: string;
      senderId?: string;
      optInRequired?: boolean;
    };
  };
  customMessageSequence?: Array<{
    dayOffset?: number; // legacy fallback
    scheduledDate?: Date;
    messageName?: string;
    messageTitle?: string;
    messageBody?: string;
    includeResponseButtons?: boolean;
    attachment?: {
      url?: string;
      filename?: string;
      contentType?: string;
    };
    channels?: {
      email?: { enabled?: boolean; templateId?: string | null };
      whatsapp?: {
        enabled?: boolean;
        templateId?: string | null;
        templateVariables?: Record<string, string> | null;
        redirectUrl?: string | null;
      };
      bulkSms?: { enabled?: boolean; templateId?: string | null };
    };
    conditions?: {
      audienceType?:
        | "all"
        | "responders"
        | "non-responders"
        | "yes"
        | "no"
        | "pending"
        | "pending-and-no"
        | "tag";
      targetTag?: string;
      delayAfterPrevious?: number;
      sendWindow?: { start?: string; end?: string };
    };
    trackingId?: string;
  }>;
  rsvpDeadline?: Date;
  eventEndDate?: Date;
  channelAnalytics?: {
    emailOpenRate?: number;
    whatsappDeliveryRate?: number;
    smsDeliveryRate?: number;
    responseRateByChannel?: Record<string, any>;
  };
  isActive: boolean;
  eventStatus?: "active" | "expired"; // Optional to avoid conflicts with existing data
  getEventStatus(): "active" | "expired";
}

const EventSchema = new Schema(
  {
    name: { type: String, required: true },
    date: { type: String, required: true },
    time: { type: String, default: null },
    location: { type: String, required: true },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    iv: { type: String, required: false },
    rsvpMessage: { type: String, required: false },
    rsvpBgColor: { type: String, required: false },
    rsvpAccentColor: { type: String, required: false },
    emailSenderMode: {
      type: String,
      enum: ["softinvites", "event", "custom"],
      default: "softinvites",
    },
    emailSenderName: { type: String, default: "", trim: true, maxlength: 70 },
    // Send an SMS to a guest when their WhatsApp message is not delivered.
    smsFallbackEnabled: { type: Boolean, default: false },
    smsFallbackDisabled: { type: Boolean, default: false },
    rsvpFormSettings: { type: Schema.Types.Mixed, default: null },
    servicePackage: {
      type: String,
      enum: ["invitation-only", "one-time-rsvp", "standard-rsvp", "full-rsvp"],
      default: "standard-rsvp",
    },
    messageCycle: { type: Number, min: 0, max: 7, default: 3 },
    channelConfig: {
      email: {
        enabled: { type: Boolean, default: true },
        required: { type: Boolean, default: true },
        replyTo: { type: String, default: null },
        trackingEnabled: { type: Boolean, default: true },
      },
      whatsapp: {
        enabled: { type: Boolean, default: false },
        businessAccountId: { type: String, default: null },
        apiKey: { type: String, default: null },
        optInRequired: { type: Boolean, default: true },
      },
      bulkSms: {
        enabled: { type: Boolean, default: false },
        provider: { type: String, default: null },
        senderId: { type: String, default: null },
        optInRequired: { type: Boolean, default: true },
      },
    },
    customMessageSequence: [
      {
        dayOffset: { type: Number, default: null },
        scheduledDate: { type: Date, default: null },
        messageName: { type: String, default: "" },
        messageTitle: { type: String, default: "" },
        messageBody: { type: String, default: "" },
        includeResponseButtons: { type: Boolean, default: true },
        attachment: {
          url: { type: String, default: null },
          filename: { type: String, default: null },
          contentType: { type: String, default: null },
        },
        channels: {
          email: {
            enabled: { type: Boolean, default: true },
            // String so it can hold either a Mongo ObjectId or a template
            // friendlyName (e.g. "rsvp_stalo") from the Content Template Manager.
            templateId: { type: String, default: null },
          },
          whatsapp: {
            enabled: { type: Boolean, default: false },
            templateId: { type: String, default: null },
            templateVariables: { type: Schema.Types.Mixed, default: null },
            redirectUrl: { type: String, default: null },
          },
          bulkSms: {
            enabled: { type: Boolean, default: false },
            templateId: { type: String, default: null },
          },
        },
        conditions: {
          audienceType: {
            type: String,
            enum: [
              "all",
              "responders",
              "non-responders",
              "yes",
              "no",
              "pending",
              "pending-and-no",
              "tag",
            ],
            default: "all",
          },
          targetTag: { type: String, default: null },
          delayAfterPrevious: { type: Number, default: 0 },
          sendWindow: {
            start: { type: String, default: null },
            end: { type: String, default: null },
          },
        },
        trackingId: { type: String, default: null },
      },
    ],
    rsvpDeadline: { type: Date, default: null },
    eventEndDate: { type: Date, default: null },
    channelAnalytics: {
      emailOpenRate: { type: Number, default: 0 },
      whatsappDeliveryRate: { type: Number, default: 0 },
      smsDeliveryRate: { type: Number, default: 0 },
      responseRateByChannel: { type: Schema.Types.Mixed, default: {} },
    },
    isActive: { type: Boolean, default: true },
    eventStatus: { type: String, enum: ["active", "expired"], required: false }, // Optional field
  },
  {
    timestamps: true,
  }
);

// Method to check if event is expired (2 days after event date)
EventSchema.methods.getEventStatus = function () {
  const eventDate = new Date(this.date);
  const expirationDate = new Date(
    eventDate.getTime() + 2 * 24 * 60 * 60 * 1000
  ); // 2 days after
  const now = new Date()

  return now > expirationDate ? "expired" : "active";
};

// Update eventStatus before save (optional)
EventSchema.pre("save", function () {
  const eventDate = new Date(this.date);
  const expirationDate = new Date(
    eventDate.getTime() + 2 * 24 * 60 * 60 * 1000
  ); // 2 days after
  const now = new Date();

  this.eventStatus = now > expirationDate ? "expired" : "active";
});

export const Event = model<EventDocument>("Event", EventSchema);
