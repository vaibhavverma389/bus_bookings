import { z } from "zod";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  phone: z
    .string()
    .trim()
    .min(7, "Phone number must be at least 7 digits")
    .max(20)
    .optional()
    .or(z.literal("")),
  age: z
    .preprocess(
      (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
      z.number().int().min(1).max(120).nullable()
    )
    .optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const pickupPointInputSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  time: z.string().trim().min(1),
  fare: z.coerce.number().min(0).optional(),
});

export const examCenterInputSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  address: z.string().trim().optional().default(""),
  fareDelta: z.coerce.number().optional().default(0),
});

export const createBusSchema = z.object({
  busNumber: z.string().trim().min(1, "Bus number is required"),
  date: z.string().trim().min(1, "Date is required"),
  departureTime: z.string().trim().min(1, "Departure time is required"),
  arrivalTime: z.string().trim().min(1, "Arrival time is required"),
  startPoint: z.string().trim().min(1, "Starting point is required"),
  destination: z.string().trim().min(1, "Destination is required"),
  driverName: z.string().trim().min(1, "Driver name is required"),
  driverPhone: z.string().trim().min(1, "Driver phone is required"),
  capacity: z.coerce.number().int().min(1).max(120),
  seatsAvailable: z.coerce.number().int().min(0).optional(),
  isAc: z.boolean({ required_error: "Please select AC or Non-AC" }),
  fare: z.coerce.number().min(0),
  notes: z.string().optional().default(""),
  pickupPoints: z.array(pickupPointInputSchema).optional().default([]),
  examCenters: z.array(examCenterInputSchema).optional().default([]),
});

export const passengerDetailsSchema = z.object({
  name: z.string().trim().min(2, "Passenger name is required").max(100),
  phone: z
    .string()
    .trim()
    .regex(/^[+\d][\d\s-]{6,18}$/, "Valid passenger phone number is required"),
  email: z
    .string()
    .trim()
    .email("Valid email is required")
    .optional()
    .or(z.literal("")),
});

export const holdBookingSchema = z.object({
  busId: z.string().regex(objectIdRegex, "Invalid busId"),
  bookingDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Booking date must be YYYY-MM-DD"),
  pickupId: z.string().trim().min(1, "Pickup ID is required"),
  examCenterId: z.string().trim().min(1, "Exam center ID is required"),
  seatNumbers: z
    .array(z.string().trim().regex(/^S\d+$/, "Invalid seat number format"))
    .min(1, "Select at least one seat")
    .max(10, "Maximum 10 seats per booking")
    .refine(
      (seats) => new Set(seats).size === seats.length,
      "Duplicate seats are not allowed"
    ),
  passengerDetails: passengerDetailsSchema,
});

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().trim().min(1, "razorpay_order_id is required"),
  razorpay_payment_id: z
    .string()
    .trim()
    .min(1, "razorpay_payment_id is required"),
  razorpay_signature: z
    .string()
    .trim()
    .min(1, "razorpay_signature is required"),
});

export const checkInSchema = z
  .object({
    qrPayload: z.string().trim().optional(),
    ticketCode: z.string().trim().optional(),
    bookingId: z.string().regex(objectIdRegex, "Invalid bookingId").optional(),
  })
  .refine(
    (data) => data.qrPayload || data.ticketCode || data.bookingId,
    "Provide qrPayload, ticketCode, or bookingId"
  );

export const updateRoleSchema = z.object({
  role: z.enum(["user", "coordinator", "admin"]),
});

export function formatZodError(error) {
  return error.issues
    .map((issue) => {
      const path = issue.path.length ? `${issue.path.join(".")}: ` : "";
      return `${path}${issue.message}`;
    })
    .join("; ");
}
