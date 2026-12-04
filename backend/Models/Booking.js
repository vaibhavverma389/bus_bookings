import mongoose from "mongoose";

const passengerDetailsSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, default: "", trim: true },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    busId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bus",
      required: true,
    },
    seatNumbers: { type: [String], required: true },
    totalAmount: { type: Number, required: true, min: 0 },

    bookingDate: { type: String, default: "" },
    pickupId: { type: String, default: "" },
    pickupLocation: { type: String, default: "" },
    pickupTime: { type: String, default: "" },
    examCenterId: { type: String, default: "" },
    examCenter: { type: String, default: "" },
    passengerDetails: { type: passengerDetailsSchema, default: null },

    orderId: { type: String, trim: true },
    paymentId: { type: String, trim: true },
    utrNumber: { type: String },
    transactionScreenshot: { type: String },

    paymentStatus: {
      type: String,
      enum: [
        "pending",
        "paid",
        "verified",
        "failed",
        "rejected",
        "refund_required",
      ],
      default: "pending",
    },

    status: {
      type: String,
      enum: ["held", "pending", "confirmed", "cancelled", "expired"],
      default: "pending",
    },

    holdExpiresAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },

    ticketCode: { type: String, trim: true },
    qrToken: { type: String, trim: true },

    boardingStatus: {
      type: String,
      enum: ["not_boarded", "boarded"],
      default: "not_boarded",
    },
    boardedAt: { type: Date, default: null },
    boardedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

bookingSchema.index({ orderId: 1 }, { unique: true, sparse: true });
bookingSchema.index({ paymentId: 1 }, { unique: true, sparse: true });
bookingSchema.index({ ticketCode: 1 }, { unique: true, sparse: true });
bookingSchema.index({ busId: 1, status: 1 });
bookingSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model("Booking", bookingSchema);
