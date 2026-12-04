import mongoose from "mongoose";

const pickupPointSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    time: { type: String, required: true, trim: true },
    fare: { type: Number, min: 0 },
  },
  { _id: false }
);

const examCenterSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, default: "", trim: true },
    fareDelta: { type: Number, default: 0 },
  },
  { _id: false }
);

const seatHoldSchema = new mongoose.Schema(
  {
    seatNumber: { type: String, required: true },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    expiresAt: { type: Date, required: true },
  },
  { _id: false }
);

const busSchema = new mongoose.Schema(
  {
    busNumber: { type: String, required: true, trim: true },
    date: { type: String, required: true },
    departureTime: { type: String, required: true },
    arrivalTime: { type: String, required: true },
    startPoint: { type: String, required: true, trim: true },
    destination: { type: String, required: true, trim: true },
    driverName: { type: String, required: true, trim: true },
    driverPhone: { type: String, required: true, trim: true },
    capacity: { type: Number, required: true, min: 1 },
    seatsAvailable: { type: Number, required: true, min: 0 },
    bookedSeats: { type: [String], default: [] },
    heldSeats: { type: [seatHoldSchema], default: [] },
    pickupPoints: { type: [pickupPointSchema], default: [] },
    examCenters: { type: [examCenterSchema], default: [] },
    isAc: { type: Boolean, required: true },
    fare: { type: Number, required: true, min: 0 },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

busSchema.index({ date: 1, startPoint: 1, destination: 1 });

const Bus = mongoose.model("Bus", busSchema);
export { Bus };
export default Bus;
