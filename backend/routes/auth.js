import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import User from "../Models/User.js";
import { protect } from "../Middleware/authMiddleware.js";
import {
  registerSchema,
  loginSchema,
  formatZodError,
} from "../validators/schemas.js";

const router = express.Router();

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many authentication attempts. Please try again after 15 minutes.",
  },
});

const generateToken = (id, role) => {
  return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: "7d" });
};

// Register
router.post("/register", authRateLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: formatZodError(parsed.error) });
    }

    const { name, email, password, phone, age } = parsed.data;
    const hashedPassword = await bcrypt.hash(password, 10);

    // Always force standard user role on self-registration
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      phone: phone || "",
      age: age ?? null,
      role: "user",
    });

    res.status(201).json({
      token: generateToken(user._id, user.role),
      role: user.role,
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern && error.keyPattern.email) {
      return res.status(400).json({ message: "Email already registered" });
    }
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

// Login
router.post("/login", authRateLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: formatZodError(parsed.error) });
    }

    const { email, password } = parsed.data;
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: "Invalid email or password" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ message: "Invalid email or password" });

    res.json({ token: generateToken(user._id, user.role), role: user.role });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

// Get current user
router.get("/me", protect, async (req, res) => {
  res.json(req.user);
});

export default router;
