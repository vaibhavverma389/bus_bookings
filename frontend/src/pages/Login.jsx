import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bus } from "lucide-react";
import API from "../api";
import "./Login.css";
import SuccessAnimation from "../components/SuccessAnimation";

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

export default function Login() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await API.post("/auth/login", formData);

      setShowSuccess(true);

      setTimeout(() => {
        localStorage.setItem("token", response.data.token);

        if (response.data.role === "admin") {
          navigate("/admin");
        } else if (response.data.role === "coordinator") {
          navigate("/coordinator");
        } else {
          navigate("/user");
        }
      }, 1600);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          "Login failed. Please check your credentials."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-overlay" aria-hidden="true" />
      <div className="auth-glow auth-glow-1" aria-hidden="true" />
      <div className="auth-glow auth-glow-2" aria-hidden="true" />

      <div className="login-shell">
        <aside className="auth-aside">
          <div className="auth-brand-pill">
            <span className="auth-brand-icon">
              <Bus size={16} />
            </span>
            <span>Smart Bus Booking</span>
          </div>

          <h1>
            Welcome Back,{" "}
            <span className="auth-gradient-text">Traveler.</span>
          </h1>
          <p className="auth-aside-copy">
            Sign in to search active bus routes, reserve your exact seat in real
            time, and manage all your tickets in one place.
          </p>

          <ul className="auth-perks">
            <li>
              <span className="perk-dot" aria-hidden="true" />
              Live seat availability &amp; zero double-booking
            </li>
            <li>
              <span className="perk-dot" aria-hidden="true" />
              Secure Razorpay checkout with instant status
            </li>
            <li>
              <span className="perk-dot" aria-hidden="true" />
              Full trip history &amp; seat tracking anytime
            </li>
          </ul>
        </aside>

        <div className="login-container">
          <div className="login-card-header">
            <span className="auth-eyebrow">Account Sign In</span>
            <h2 className="login-subtitle">Sign in to continue</h2>
            <p className="login-helper">
              Enter your registered email and password below.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="login-form" autoComplete="off">
            <div className="login-field">
              <label htmlFor="email">Email Address</label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                required
                autoFocus
              />
            </div>

            <div className="login-field">
              <label htmlFor="password">Password</label>
              <div className="password-input-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  id="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <EyeIcon open={showPassword} />
                </button>
              </div>
            </div>

            {error && (
              <p className="login-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="login-btn" disabled={loading}>
              {loading ? "Logging in..." : "Login to Dashboard"}
            </button>
          </form>

          <div className="login-footer">
            <p>
              Don&apos;t have an account?{" "}
              <Link to="/register" className="login-link">
                Create Free Account
              </Link>
            </p>
          </div>
        </div>
      </div>

      {showSuccess && (
        <div className="anim-overlay">
          <div className="anim-card">
            <SuccessAnimation />
          </div>
        </div>
      )}
    </div>
  );
}
