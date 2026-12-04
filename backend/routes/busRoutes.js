import express from "express";
import { Bus } from "../Models/Bus.js";
import { protect, adminOnly } from "../Middleware/authMiddleware.js";
import { createBusSchema, formatZodError } from "../validators/schemas.js";
import { getBusOptions, releaseExpiredHolds } from "../utils/bookingService.js";

const router = express.Router();

// Add bus
router.post("/", protect, adminOnly, async (req, res) => {
  try {
    if (req.body.isAc === undefined) {
      return res.status(400).json({
        message: "Please select AC or Non-AC",
      });
    }

    const parsed = createBusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: formatZodError(parsed.error) });
    }

    const data = parsed.data;
    const seatsAvailable =
      data.seatsAvailable !== undefined
        ? Math.min(data.seatsAvailable, data.capacity)
        : data.capacity;

    const bus = await Bus.create({
      ...data,
      seatsAvailable,
    });

    res.status(201).json(bus);
  } catch (error) {
    console.error("ADD BUS ERROR:", error);
    res.status(500).json({ message: "Failed to add bus" });
  }
});

// Get single bus
router.get("/:id", async (req, res) => {
  try {
    await releaseExpiredHolds(req.params.id);
    const bus = await Bus.findById(req.params.id);
    if (!bus) return res.status(404).json({ message: "Bus not found" });

    const { pickupPoints, examCenters } = getBusOptions(bus);
    res.json({
      ...bus.toObject(),
      pickupPoints,
      examCenters,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Search buses
router.get("/", async (req, res) => {
  try {
    await releaseExpiredHolds();

    const { from, to, date, ac, nonAc, isAc } = req.query;
    const filter = {};

    if (from) filter.startPoint = new RegExp(from, "i");
    if (to) filter.destination = new RegExp(to, "i");
    if (date) filter.date = date;

    if (ac === "1" && nonAc === "0") {
      filter.isAc = true;
    } else if (ac === "0" && nonAc === "1") {
      filter.isAc = false;
    } else if (isAc === "true") {
      filter.isAc = true;
    } else if (isAc === "false") {
      filter.isAc = false;
    }

    const buses = await Bus.find(filter).sort({ date: 1, departureTime: 1 });
    res.json(buses);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Delete bus
router.delete("/:id", protect, adminOnly, async (req, res) => {
  try {
    const deleted = await Bus.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Bus not found" });
    res.json({ message: "Bus deleted" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
