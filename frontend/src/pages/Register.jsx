import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bus } from "lucide-react";
import API from "../api";
import "./Register.css";

function EyeIcon({ open }) {
  return open ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-6.94" />
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function Register() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    phone: "",
    age: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData((s) => ({ ...s, [e.target.name]: e.target.value }));
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name.trim() || !formData.email.trim()) {
      setError("Please enter your name and email address.");
      return;
    }

    if (formData.password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await API.post("/auth/register", {
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        phone: formData.phone.trim(),
        age: formData.age ? parseInt(formData.age, 10) : null,
      });
      navigate("/login");
    } catch (err) {
      console.error(err);
      setError(
        err?.response?.data?.message ||
          "Registration failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="register-page">
      <div className="register-overlay" aria-hidden="true" />
      <div className="register-glow register-glow-1" aria-hidden="true" />
      <div className="register-glow register-glow-2" aria-hidden="true" />

      <main className="register-wrapper" role="main">
        <aside className="register-aside">
          <div className="register-brand-pill">
            <span className="register-brand-icon">
              <Bus size={16} />
            </span>
            <span>Smart Bus Booking</span>
          </div>

          <h1>
            Start Riding{" "}
            <span className="register-gradient-text">Smarter Today.</span>
          </h1>
          <p className="register-aside-copy">
            Join in seconds to unlock interactive seat selection, AC &amp;
            Non-AC route search, and instant Razorpay-verified booking tickets.
          </p>

          <ul className="register-perks">
            <li>
              <span className="register-perk-dot" aria-hidden="true" />
              Pick your preferred seat before checkout
            </li>
            <li>
              <span className="register-perk-dot" aria-hidden="true" />
              Encrypted accounts with JWT &amp; bcrypt security
            </li>
            <li>
              <span className="register-perk-dot" aria-hidden="true" />
              Instant access to your My Bookings dashboard
            </li>
          </ul>
        </aside>

        <section className="register-card">
          <header className="register-header">
            <span className="register-eyebrow">Create Account</span>
            <h2 className="register-title">Join Smart Bus</h2>
            <p className="register-subtitle">
              Fill in your details to start booking buses.
            </p>
          </header>

          <form
            onSubmit={handleSubmit}
            className="register-form"
            autoComplete="off"
            noValidate
          >
            <div className="register-field">
              <label htmlFor="name">Full Name</label>
              <input
                id="name"
                name="name"
                type="text"
                value={formData.name}
                onChange={handleChange}
                placeholder="Enter your full name"
                required
                aria-required="true"
              />
            </div>

            <div className="register-field">
              <label htmlFor="email">Email Address</label>
              <input
                id="email"
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                required
                aria-required="true"
              />
            </div>

            <div className="register-form-row">
              <div className="register-field">
                <label htmlFor="phone">Phone Number</label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="+91 98765 43210"
                  inputMode="tel"
                />
              </div>

              <div className="register-field">
                <label htmlFor="age">Age</label>
                <input
                  id="age"
                  name="age"
                  type="number"
                  min="1"
                  max="120"
                  value={formData.age}
                  onChange={handleChange}
                  placeholder="22"
                />
              </div>
            </div>

            <div className="register-field">
              <label htmlFor="password">Password</label>
              <div className="register-password-wrap">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="At least 6 characters"
                  required
                  aria-required="true"
                  minLength={6}
                />
                <button
                  type="button"
                  className="register-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <EyeIcon open={showPassword} />
                </button>
              </div>
            </div>

            <div className="register-field">
              <label htmlFor="confirmPassword">Confirm Password</label>
              <div className="register-password-wrap">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder="Re-enter your password"
                  required
                  aria-required="true"
                  minLength={6}
                />
                <button
                  type="button"
                  className="register-password-toggle"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword ? "Hide password" : "Show password"
                  }
                >
                  <EyeIcon open={showConfirmPassword} />
                </button>
              </div>
            </div>

            {error && (
              <p className="register-error" role="alert">
                {error}
              </p>
            )}

            <div className="register-actions">
              <button
                type="submit"
                className={`register-btn ${loading ? "loading" : ""}`}
                disabled={loading}
                aria-busy={loading}
              >
                {loading ? "Creating Account..." : "Create Free Account"}
              </button>
            </div>
          </form>

          <div className="register-footer">
            <p>
              Already have an account?{" "}
              <Link to="/login" className="register-link">
                Sign In
              </Link>
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
