import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_12345";
process.env.RZP_KEY = process.env.RZP_KEY || "rzp_test_key";
process.env.RZP_SECRET = process.env.RZP_SECRET || "rzp_test_secret_123";
process.env.RZP_WEBHOOK_SECRET =
  process.env.RZP_WEBHOOK_SECRET || "whsec_test_secret_123";

import {
  holdBookingSchema,
  verifyPaymentSchema,
  checkInSchema,
  registerSchema,
} from "../validators/schemas.js";
import {
  BookingError,
  resolvePickupAndExamCenter,
  verifyRazorpaySignature,
  verifyWebhookSignature,
  holdSeatsAndCreateBooking,
  confirmBookingPayment,
} from "../utils/bookingService.js";
import { generateTicketPdfBuffer } from "../utils/ticketPdf.js";
import Bus from "../Models/Bus.js";
import Booking from "../Models/Booking.js";
import { app } from "../server.js";

test("Zod schemas validate booking date, pickupId, examCenterId, seats, and passengerDetails", () => {
  const validBusId = new mongoose.Types.ObjectId().toString();

  const ok = holdBookingSchema.safeParse({
    busId: validBusId,
    bookingDate: "2026-12-20",
    pickupId: "pickup_gate1",
    examCenterId: "center_main",
    seatNumbers: ["S1", "S2"],
    passengerDetails: {
      name: "Aarav Sharma",
      phone: "+91 9876543210",
      email: "aarav@example.com",
    },
  });
  assert.equal(ok.success, true);

  const badDate = holdBookingSchema.safeParse({
    busId: validBusId,
    bookingDate: "20/12/2026",
    pickupId: "pickup_gate1",
    examCenterId: "center_main",
    seatNumbers: ["S1"],
    passengerDetails: { name: "Aarav", phone: "9876543210" },
  });
  assert.equal(badDate.success, false);

  const dupSeats = holdBookingSchema.safeParse({
    busId: validBusId,
    bookingDate: "2026-12-20",
    pickupId: "pickup_gate1",
    examCenterId: "center_main",
    seatNumbers: ["S4", "S4"],
    passengerDetails: { name: "Aarav", phone: "9876543210" },
  });
  assert.equal(dupSeats.success, false);

  const badVerify = verifyPaymentSchema.safeParse({
    razorpay_order_id: "",
    razorpay_payment_id: "pay_123",
    razorpay_signature: "sig",
  });
  assert.equal(badVerify.success, false);

  const okCheckIn = checkInSchema.safeParse({ ticketCode: "SB-1234ABCD" });
  assert.equal(okCheckIn.success, true);

  const badCheckIn = checkInSchema.safeParse({});
  assert.equal(badCheckIn.success, false);

  const okRegister = registerSchema.safeParse({
    name: "Priya",
    email: "PRIYA@example.com",
    password: "password123",
  });
  assert.equal(okRegister.success, true);
  assert.equal(okRegister.data.email, "priya@example.com");
});

test("Backend calculates authoritative fare from pickup and exam center and rejects invalid selections", () => {
  const bus = {
    _id: new mongoose.Types.ObjectId(),
    date: "2026-12-20",
    capacity: 40,
    startPoint: "Campus Gate",
    destination: "City Center",
    departureTime: "07:00",
    fare: 200,
    pickupPoints: [
      { id: "p1", name: "Hostel Block A", time: "06:30", fare: 250 },
      { id: "p2", name: "Main Gate", time: "07:00", fare: 200 },
    ],
    examCenters: [
      { id: "c1", name: "Exam Center North", fareDelta: 50 },
      { id: "c2", name: "Exam Center South", fareDelta: 0 },
    ],
  };

  const result = resolvePickupAndExamCenter(bus, {
    pickupId: "p1",
    examCenterId: "c1",
    bookingDate: "2026-12-20",
    seatNumbers: ["S1", "S2"],
  });

  assert.equal(result.unitFare, 300);
  assert.equal(result.totalAmount, 600);
  assert.equal(result.pickup.name, "Hostel Block A");
  assert.equal(result.center.name, "Exam Center North");

  assert.throws(
    () =>
      resolvePickupAndExamCenter(bus, {
        pickupId: "invalid_pickup",
        examCenterId: "c1",
        bookingDate: "2026-12-20",
        seatNumbers: ["S1"],
      }),
    BookingError
  );

  assert.throws(
    () =>
      resolvePickupAndExamCenter(bus, {
        pickupId: "p1",
        examCenterId: "c1",
        bookingDate: "2026-12-20",
        seatNumbers: ["S45"],
      }),
    BookingError
  );
});

test("Razorpay checkout and webhook HMAC-SHA256 verification accept valid signatures and reject tampering", () => {
  const orderId = "order_test_001";
  const paymentId = "pay_test_001";
  const validSig = crypto
    .createHmac("sha256", process.env.RZP_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  assert.equal(
    verifyRazorpaySignature({ orderId, paymentId, signature: validSig }),
    true
  );
  assert.equal(
    verifyRazorpaySignature({
      orderId,
      paymentId: "pay_tampered",
      signature: validSig,
    }),
    false
  );

  const rawBody = Buffer.from(
    JSON.stringify({ event: "payment.captured", payload: {} }),
    "utf8"
  );
  const webhookSig = crypto
    .createHmac("sha256", process.env.RZP_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");

  assert.equal(
    verifyWebhookSignature(rawBody, webhookSig, process.env.RZP_WEBHOOK_SECRET),
    true
  );
  assert.equal(
    verifyWebhookSignature(rawBody, "0000", process.env.RZP_WEBHOOK_SECRET),
    false
  );
});

test("PDF ticket generator produces a valid PDF containing QR boarding pass", async () => {
  const booking = {
    _id: new mongoose.Types.ObjectId(),
    ticketCode: "SB-99AABB11",
    qrToken: "token_xyz_123",
    bookingDate: "2026-12-20",
    pickupLocation: "Hostel Block A",
    pickupTime: "06:30",
    examCenter: "Exam Center North",
    seatNumbers: ["S5", "S6"],
    totalAmount: 600,
    paymentStatus: "paid",
    paymentId: "pay_123",
    orderId: "order_123",
    passengerDetails: {
      name: "Vaibhav Verma",
      phone: "+91 9876543210",
      email: "vaibhav@example.com",
    },
  };

  const bus = {
    busNumber: "UP32-EX-101",
    date: "2026-12-20",
    isAc: true,
    startPoint: "Hostel Block A",
    departureTime: "06:30",
    destination: "Exam Center North",
  };

  const pdfBuffer = await generateTicketPdfBuffer(booking, bus, null);
  assert.equal(Buffer.isBuffer(pdfBuffer), true);
  assert.ok(pdfBuffer.length > 1000);
  assert.equal(pdfBuffer.subarray(0, 5).toString("utf8"), "%PDF-");
});

test("Concurrent last-seat holds allow only one reservation and reject the second with 409", async () => {
  const busId = new mongoose.Types.ObjectId();
  const user1 = new mongoose.Types.ObjectId();
  const user2 = new mongoose.Types.ObjectId();

  const busState = {
    _id: busId,
    busNumber: "BUS-01",
    date: "2026-12-25",
    departureTime: "07:00",
    startPoint: "Campus",
    destination: "Exam Hall",
    capacity: 1,
    seatsAvailable: 1,
    bookedSeats: [],
    heldSeats: [],
    fare: 150,
    pickupPoints: [{ id: "p1", name: "Campus", time: "07:00", fare: 150 }],
    examCenters: [{ id: "c1", name: "Exam Hall", fareDelta: 0 }],
  };

  const origStartSession = mongoose.startSession;
  const origBookingFind = Booking.find;
  const origBusFindById = Bus.findById;
  const origBusFindOneAndUpdate = Bus.findOneAndUpdate;
  const origBookingCreate = Booking.create;

  mongoose.startSession = async () => ({
    withTransaction: async (fn) => fn(),
    endSession: async () => {},
  });
  Booking.find = async () => [];
  Bus.findById = () => ({
    session: () => Promise.resolve(busState),
    then: (res) => res(busState),
  });
  Bus.findOneAndUpdate = async (filter, update) => {
    const requested = filter.bookedSeats?.$nin || [];
    const conflictBooked = requested.some((s) =>
      busState.bookedSeats.includes(s)
    );
    const conflictHeld = busState.heldSeats.some(
      (h) => requested.includes(h.seatNumber) && h.expiresAt > new Date()
    );
    if (
      conflictBooked ||
      conflictHeld ||
      busState.seatsAvailable < requested.length
    ) {
      return null;
    }
    busState.heldSeats.push(...update.$push.heldSeats.$each);
    busState.seatsAvailable += update.$inc.seatsAvailable;
    return busState;
  };
  Booking.create = async (docs) => docs;

  try {
    const reqPayload = {
      busId,
      seatNumbers: ["S1"],
      bookingDate: "2026-12-25",
      pickupId: "p1",
      examCenterId: "c1",
      passengerDetails: { name: "Student", phone: "9876543210", email: "" },
    };

    const [r1, r2] = await Promise.allSettled([
      holdSeatsAndCreateBooking({ userId: user1, ...reqPayload }),
      holdSeatsAndCreateBooking({ userId: user2, ...reqPayload }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.statusCode, 409);
    assert.equal(busState.seatsAvailable, 0);
  } finally {
    mongoose.startSession = origStartSession;
    Booking.find = origBookingFind;
    Bus.findById = origBusFindById;
    Bus.findOneAndUpdate = origBusFindOneAndUpdate;
    Booking.create = origBookingCreate;
  }
});

test("Confirming an already-confirmed order (webhook/verify retry) is idempotent", async () => {
  const existingBooking = {
    _id: new mongoose.Types.ObjectId(),
    orderId: "order_dup_1",
    paymentId: "pay_dup_1",
    status: "confirmed",
    paymentStatus: "paid",
    seatNumbers: ["S2"],
  };

  const origStartSession = mongoose.startSession;
  const origFindOne = Booking.findOne;

  mongoose.startSession = async () => ({
    withTransaction: async (fn) => fn(),
    endSession: async () => {},
  });
  Booking.findOne = () => ({
    session: () => Promise.resolve(existingBooking),
    then: (res) => res(existingBooking),
  });

  try {
    const res = await confirmBookingPayment({
      orderId: "order_dup_1",
      paymentId: "pay_dup_1",
      skipSignatureCheck: true,
    });
    assert.equal(res.alreadyConfirmed, true);
    assert.equal(res.booking._id, existingBooking._id);
  } finally {
    mongoose.startSession = origStartSession;
    Booking.findOne = origFindOne;
  }
});

test("Express app sets Helmet security headers and rate-limits login attempts", async () => {
  const { PassThrough } = await import("node:stream");
  const { IncomingMessage, ServerResponse } = await import("node:http");

  const runExpressRequest = (ip, bodyObj) =>
    new Promise((resolve) => {
      const socket = new PassThrough();
      socket.remoteAddress = ip;
      const req = new IncomingMessage(socket);
      req.method = "POST";
      req.url = "/api/auth/login";
      const payload = Buffer.from(JSON.stringify(bodyObj), "utf8");
      req.headers = {
        "content-type": "application/json",
        "content-length": String(payload.length),
      };
      req.push(payload);
      req.push(null);

      const res = new ServerResponse(req);
      const chunks = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      res.write = (chunk, ...args) => {
        if (chunk) chunks.push(Buffer.from(chunk));
        return origWrite(chunk, ...args);
      };
      res.end = (chunk, ...args) => {
        if (chunk) chunks.push(Buffer.from(chunk));
        resolve({
          status: res.statusCode,
          headers: res.getHeaders(),
          body: Buffer.concat(chunks).toString("utf8"),
        });
        return origEnd(chunk, ...args);
      };
      app(req, res);
    });

  let lastRes = null;
  for (let i = 0; i < 16; i += 1) {
    lastRes = await runExpressRequest("203.0.113.42", {
      email: "",
      password: "",
    });
    if (i === 0) {
      assert.equal(lastRes.headers["x-content-type-options"], "nosniff");
      assert.equal(lastRes.status, 400);
    }
  }
  assert.equal(lastRes.status, 429);
});
