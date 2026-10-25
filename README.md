# 🚌 Smart Bus Booking System

A production-ready, full-stack **Bus Ticket Reservation and Fleet Management System** built with the **MERN Stack** (MongoDB, Express.js, React.js, Node.js) featuring secure payment gateway integration, real-time seat selection, and Role-Based Access Control (RBAC).

🌐 **Live Demo:** [https://www.thesmartbu.me/](https://www.thesmartbu.me/)  
📁 **Repository:** [https://github.com/vaibhavverma389/bus_bookings](https://github.com/vaibhavverma389/bus_bookings)

---

## 📑 Table of Contents
- [Key Features](#-key-features)
- [System Architecture](#-system-architecture)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [API Endpoints](#-api-endpoints)
- [Database Models](#-database-models)
- [Environment Variables](#-environment-variables)
- [Getting Started](#-getting-started)
- [Deployment](#-deployment)
- [Author](#-author)

---

## ✨ Key Features

### 👤 User Module
- **Authentication & Authorization:** Secure registration and login using JWT (JSON Web Tokens) and bcrypt password hashing.
- **Smart Bus Search & Filtering:** Filter buses dynamically by source, destination, travel date, and coach type (AC / Non-AC).
- **Interactive Seat Layout:** Real-time seat matrix visualizing available, selected, and reserved seats to prevent double-booking.
- **Integrated Payment Gateway:** End-to-end checkout powered by **Razorpay**, verified with server-side HMAC-SHA256 signature validation.
- **Booking Management:** Instant booking confirmation and access to personal booking history with real-time status tracking.
- **User Profile:** Manage personal account details and travel preferences.

### 🧑‍💼 Admin Module
- **Fleet & Route Management:** Add, update, schedule, and delete buses (timings, routes, capacity, fare, driver details, AC/Non-AC types).
- **Booking Oversight:** Real-time visibility into all customer bookings, transaction amounts, seat allocations, and payment statuses.
- **User Management & RBAC:** View registered users and promote/demote user roles with safeguards against modifying self or other administrators.
- **Automated Seat Inventory Sync:** Dynamic seat release and availability updates on booking cancellation or deletion.

---

## 🏗 System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                   React 18 Client (SPA)                     │
│  (React Router v6, Material-UI, Axios Interceptors, AOS)    │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / REST APIs
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                 Express.js / Node.js API                    │
│   ┌───────────────────┬─────────────────────────────────┐   │
│   │  Auth Middleware  │   RBAC (User / Admin Roles)     │   │
│   ├───────────────────┼─────────────────────────────────┤   │
│   │  Razorpay SDK     │   HMAC-SHA256 Verification      │   │
│   └───────────────────┴─────────────────────────────────┘   │
└──────────────────────────────┬──────────────────────────────┘
                               │ Mongoose ODM
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                     MongoDB Atlas                           │
│          Collections: Users | Buses | Bookings              │
└─────────────────────────────────────────────────────────────┘
```

---

## 🛠 Tech Stack

### Frontend
- **Framework:** React.js (v18)
- **Routing:** React Router DOM (v6)
- **UI & Icons:** Material-UI (`@mui/material`, `@mui/x-data-grid`), Lucide Icons (`lucide-react`)
- **Animations:** AOS (Animate On Scroll), Lottie React (`lottie-react`)
- **HTTP Client:** Axios (configured with automated JWT request interceptors)
- **Styling:** Custom CSS3 with responsive layouts

### Backend
- **Runtime:** Node.js (ES Modules)
- **Framework:** Express.js
- **Database:** MongoDB Atlas
- **ODM:** Mongoose (v7)
- **Authentication:** JSON Web Tokens (`jsonwebtoken`), `bcryptjs`
- **Payment Processing:** Razorpay Node.js SDK & Node Crypto
- **File Handling:** Multer

---

## 📂 Project Structure

```text
bus_bookings/
├── backend/
│   ├── config/
│   │   └── db.js                 # MongoDB connection setup
│   ├── Middleware/
│   │   └── authMiddleware.js     # JWT verification & admin-only guard
│   ├── Models/
│   │   ├── Booking.js            # Booking schema (seats, payment, status)
│   │   ├── Bus.js                # Bus schema (routes, timing, seats, fare)
│   │   └── User.js               # User schema (roles: user/admin)
│   ├── routes/
│   │   ├── auth.js               # Register, login, /me endpoint
│   │   ├── bookingRoutes.js      # Booking lifecycle & seat reservation
│   │   ├── busRoutes.js          # Search, create, delete buses
│   │   ├── paymentRoutes.js      # Razorpay order creation & signature verification
│   │   └── userRoutes.js         # User administration & role management
│   ├── server.js                 # Express server entry point
│   └── package.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   │   ├── NavbarAdmin.jsx   # Admin navigation bar
│   │   │   ├── NavbarLanding.jsx # Public navigation bar
│   │   │   ├── NavbarUser.jsx    # Authenticated user navigation bar
│   │   │   └── SuccessAnimation.jsx
│   │   ├── pages/
│   │   │   ├── AdminDashboard.jsx
│   │   │   ├── BookBus.jsx       # Interactive seat layout & Razorpay checkout
│   │   │   ├── HomePage.jsx      # Animated landing page
│   │   │   ├── Login.jsx
│   │   │   ├── ManageBookings.jsx
│   │   │   ├── ManageBuses.jsx
│   │   │   ├── ManageUsers.jsx
│   │   │   ├── MyBookings.jsx
│   │   │   ├── Profile.jsx
│   │   │   ├── Register.jsx
│   │   │   ├── SearchResults.jsx
│   │   │   └── UserDashboard.jsx # Bus search and discovery
│   │   ├── api.jsx               # Centralized Axios instance with interceptors
│   │   ├── App.jsx               # Route definitions and dynamic navbar selection
│   │   └── index.jsx             # React DOM root render
│   └── package.json
│
└── README.md
```

---

## 🔌 API Endpoints

### 🔐 Authentication (`/api/auth`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register new user account |
| `POST` | `/api/auth/login` | Public | Authenticate user & return JWT |
| `GET` | `/api/auth/me` | User / Admin | Retrieve current authenticated user profile |

### 🚌 Buses (`/api/buses`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/buses` | Public | Search buses with query filters (`from`, `to`, `date`, `ac`, `nonAc`) |
| `GET` | `/api/buses/:id` | Public | Get single bus specifications |
| `POST` | `/api/buses` | Admin | Create and schedule a new bus |
| `DELETE` | `/api/buses/:id` | Admin | Delete bus and related schedule |

### 🎟️ Bookings (`/api/bookings`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/bookings/seats/:busId` | User / Admin | Get live seat availability and fare |
| `POST` | `/api/bookings` | User | Confirm booking and atomically lock seats |
| `GET` | `/api/bookings/my` | User | Get current user's booking history |
| `PATCH` | `/api/bookings/:id/cancel` | User / Admin | Cancel booking and release reserved seats |
| `GET` | `/api/bookings` | Admin | Retrieve all customer bookings |
| `PATCH` | `/api/bookings/:id/verify` | Admin | Update booking payment verification status |
| `DELETE` | `/api/bookings/:id` | Admin | Delete booking record and restore seat capacity |

### 💳 Payments (`/api/payment`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/payment/create-order` | User | Generate Razorpay transaction order ID |
| `POST` | `/api/payment/verify` | User | Verify HMAC SHA-256 payment signature |

### 👥 Users (`/api/users`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/users` | Admin | List all registered users |
| `PUT` | `/api/users/:id/role` | Admin | Promote or demote user access role |
| `DELETE` | `/api/users/:id` | Admin | Delete user record |

---

## 🗄 Database Models

- **User:** `name`, `email` (unique), `password` (hashed), `phone`, `age`, `role` (`user` | `admin`).
- **Bus:** `busNumber`, `date`, `departureTime`, `arrivalTime`, `startPoint`, `destination`, `driverName`, `driverPhone`, `capacity`, `seatsAvailable`, `bookedSeats` (`[String]`), `isAc` (`Boolean`), `fare`, `notes`.
- **Booking:** `userId` (ref User), `busId` (ref Bus), `seatNumbers` (`[String]`), `totalAmount`, `paymentId`, `orderId`, `paymentStatus` (`pending` | `paid` | `verified` | `rejected`), `status` (`pending` | `confirmed` | `cancelled`), timestamps.

---

## 🔐 Environment Variables

### Backend (`backend/.env`)
```env
PORT=5001
MONGO_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/bus_booking?retryWrites=true&w=majority
JWT_SECRET=your_jwt_secret_key
RZP_KEY=your_razorpay_key_id
RZP_SECRET=your_razorpay_key_secret
```

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v16.x or higher)
- npm or yarn
- MongoDB Atlas account or local MongoDB instance
- Razorpay account (for test API keys)

### 1. Clone the repository
```bash
git clone https://github.com/vaibhavverma389/bus_bookings.git
cd bus_bookings
```

### 2. Configure Backend
```bash
cd backend
npm install
```
- Create a `.env` file in the `backend/` directory using the environment variables listed above.
- Start the backend server:
```bash
# Development mode with Nodemon
npm run dev

# Production mode
npm start
```
The backend will run on `http://localhost:5001`.

### 3. Configure Frontend
```bash
cd ../frontend
npm install
```
- Verify API URL inside `frontend/src/api.jsx` (set to `http://localhost:5001/api` for local development or your production URL).
- Start the React development server:
```bash
npm start
```
The application will launch on `http://localhost:3000`.

---

## 📦 Deployment

- **Frontend:** Hosted on [Vercel](https://vercel.com/)
- **Backend:** Hosted on [Vercel Serverless / Cloud Hosting](https://vercel.com/)
- **Database:** [MongoDB Atlas](https://www.mongodb.com/atlas)

---

## 👨‍💻 Author

**Vaibhav Verma**  
- GitHub: [@vaibhavverma389](https://github.com/vaibhavverma389)  
- Live Project: [thesmartbu.me](https://www.thesmartbu.me/)
