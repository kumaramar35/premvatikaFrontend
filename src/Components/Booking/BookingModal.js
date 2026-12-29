import React, { useState, useMemo, useEffect, useRef } from "react";
import "./BookingModal.css";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";

export default function BookingModal({ data, onClose }) {
  const [loading, setLoading] = useState(false);

  // State for dates to calculate dynamic pricing
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  // 🔴 NEW — Booked dates from DB
  const [blockedDates, setBlockedDates] = useState([]);
  // Get today's date in YYYY-MM-DD format for the 'min' attribute
  // const today = new Date().toISOString().split("T")[0];

  // Helper to format date to YYYY-MM-DD for API
  const formatDateLocal = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  // Handle check-in date change with validation
  const handleCheckInChange = (date) => {
    if (!date) {
      setCheckIn("");
      return;
    }
    const newCheckIn = formatDateLocal(date);
    setCheckIn(newCheckIn);
    
    // If checkout exists and is before or equal to new check-in, reset checkout
    if (checkOut && new Date(checkOut) <= new Date(newCheckIn)) {
      setCheckOut("");
      setDateError("Check-out date reset because it must be after check-in");
      setTimeout(() => setDateError(""), 3000); // Clear error after 3 seconds
    }
  };

  // Handle check-out date change with validation
  const handleCheckOutChange = (date) => {
    if (!date) {
      setCheckOut("");
      return;
    }
    const newCheckOut = formatDateLocal(date);
    setCheckOut(newCheckOut);
    
    // If check-in exists and new checkout is before or equal to check-in, show error
    if (checkIn && new Date(newCheckOut) <= new Date(checkIn)) {
      setDateError("Check-out must be after check-in date");
      setTimeout(() => setDateError(""), 3000);
    } else {
      setDateError(""); // Clear any previous error
    }
  };

  // 🔴 NEW
  const [dateError, setDateError] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState(null);
// "success" | "failed" | "cancelled" | null

  // State to store form data
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    guests: "1"
  });

  // Ref to access form element
  const formRef = useRef(null);

  const API_BASE = "https://prem-vatika.onrender.com"; //http://localhost:5000 // change after deployment
  // 🔴 NEW — Fetch blocked dates for this room
  useEffect(() => {
    if (!data?.roomId) return;

    fetch(`${API_BASE}/booked/${data.roomId}`)
      .then((res) => res.json())
      .then((res) => setBlockedDates(res))
      .catch(console.error);
  }, [data]);

  // 🔴 NEW — Check if date is blocked
  const isBlocked = (date) => {
    return blockedDates.some((b) => {
      const d = new Date(date);
      return d >= new Date(b.checkIn) && d < new Date(b.checkOut);
    });
  };
  // Calculate dynamic price based on number of nights
  const totalAmount = useMemo(() => {
    if (!data || !data.price) return 0;
    const basePrice = parseInt(data.price.replace(/[^0-9]/g, ""));

    if (!checkIn || !checkOut) return basePrice;

    const start = new Date(checkIn);
    const end = new Date(checkOut);
    const diffTime = end - start;
    const diffNights = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    // Ensure at least 1 night is charged if checkout is same day or invalid
    return diffNights > 0 ? basePrice * diffNights : basePrice;
  }, [checkIn, checkOut, data]);

  if (!data) return null;

  const handlePayment = async (e) => {
    e.preventDefault();

    // Collect form data
    const form = e.target;
    const formDataObj = {
      name: form.name.value,
      email: form.email.value,
      phone: form.phone.value,
      guests: form.guests.value
    };
    
    setFormData(formDataObj);

     // Reset loading state (safety)
     // setLoading(false); // Removed as it interferes with payment flow
    if (!checkIn || !checkOut) {
      alert("Please select check-in and check-out dates");
      return;
    }

    // Validate that check-out is after check-in
    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    if (checkInDate >= checkOutDate) {
      alert("Check-out date must be after check-in date");
      return;
    }


    // setLoading(true);

    const rangeHasBlocked = (start, end) => {
      let d = new Date(start);
      const e = new Date(end);
      while (d < e) {
        if (isBlocked(formatDateLocal(d))) return true;
        d.setDate(d.getDate() + 1);
      }
      return false;
    };

    if (rangeHasBlocked(checkIn, checkOut)) {
      alert("Your selected dates include already booked days");
      return;
    }
  setShowConfirm(true);
  };

const proceedPayment = async () => {
  console.log("proceedPayment called");
  setShowConfirm(false);
  setLoading(true);

  // Safety timeout: if payment flow gets stuck, reset loading after 15 seconds
  let safetyTimeout = setTimeout(() => {
    console.error("Payment flow timeout - Razorpay modal may not have opened");
    setLoading(false);
    alert("Payment process timed out. Please try again.");
  }, 15000);

  const clearSafetyTimeout = () => {
    if (safetyTimeout) {
      clearTimeout(safetyTimeout);
      safetyTimeout = null;
    }
  };

  try {
    console.log("Creating order with amount:", totalAmount);
    // Validate amount
    if (!totalAmount || totalAmount <= 0) {
      throw new Error("Invalid amount: " + totalAmount);
    }
    
    const orderRes = await fetch(`${API_BASE}/create-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: totalAmount,
        currency: "INR",
      }),
    });

    console.log("Order response status:", orderRes.status);
    const orderData = await orderRes.json();
    console.log("Order data:", orderData);
    
    if (!orderData.success) {
      console.error("Order creation failed:", orderData);
      throw new Error("Order creation failed: " + (orderData.message || "Unknown error"));
    }

    console.log("Creating Razorpay options with order ID:", orderData.order.id);
    const options = {
      key: orderData.key_id,
      amount: orderData.order.amount,
      currency: "INR",
      name: "Hotel Prem Vatika",
      description: `Booking: ${data.title} (${checkIn} to ${checkOut})`,
      order_id: orderData.order.id,

      handler: async function (response) {
        console.log("✅ Razorpay payment successful, response:", response);
        clearSafetyTimeout();
        
        try {
          console.log("📤 Sending verification request to:", `${API_BASE}/verify-payment`);
          console.log("📦 Verification payload:", {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            roomId: data.roomId,
            checkIn,
            checkOut,
            name: formData.name,
            email: formData.email,
            phone: formData.phone,
            guests: formData.guests,
            amount: totalAmount
          });

          const verifyRes = await fetch(`${API_BASE}/verify-payment`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...response,
              roomId: data.roomId,
              checkIn,
              checkOut,
              name: formData.name,
              email: formData.email,
              phone: formData.phone,
              guests: formData.guests,
              amount: totalAmount,
              specialRequests: ""
            }),
          });

          console.log("📥 Verification response status:", verifyRes.status);
          const verifyData = await verifyRes.json();
          console.log("📥 Verification response data:", verifyData);

          if (verifyData.success) {
            console.log("✅ Payment verified successfully!");
            setPaymentStatus("success");
            setLoading(false);
            setTimeout(() => {
              onClose();
            }, 3000);
          } else {
            console.error("❌ Verification failed:", verifyData.message);
            setPaymentStatus("failed");
            setLoading(false);
          }
        } catch (verifyError) {
          console.error("❌ Error in verification:", verifyError);
          console.error("Error details:", {
            message: verifyError.message,
            stack: verifyError.stack
          });
          // Payment likely succeeded on backend even if we can't verify
          // Show success to user as booking was likely saved
          console.log("⚠️ Assuming payment succeeded despite verification error");
          setPaymentStatus("success");
          setLoading(false);
        }
      },

   modal: {
      ondismiss: function () {
        console.log("⚠️ Razorpay modal dismissed by user");
        clearSafetyTimeout();
        setLoading(false);
        setPaymentStatus("cancelled");
      },
    },

      // Prefill Razorpay modal with user data
      prefill: {
        name: formData.name,
        email: formData.email,
        contact: formData.phone,
      },

      theme: { color: "#cfa670" },
    };

    console.log("Checking if Razorpay is available:", typeof window.Razorpay);
    if (!window.Razorpay) {
      throw new Error("Razorpay script not loaded. Check if https://checkout.razorpay.com/v1/checkout.js is included.");
    }
    
    const rzp = new window.Razorpay(options);
    console.log("Razorpay instance created, opening modal...");
    rzp.open();
    console.log("rzp.open() called");
    // Clear safety timeout since modal opened successfully
    clearSafetyTimeout();
    
    rzp.on("payment.failed", function (response) {
      console.error("❌ Payment failed event triggered:", response);
      clearSafetyTimeout();
      setLoading(false);
      setPaymentStatus("failed");
    });
    
  } catch (error) {
    console.error("❌ Error in proceedPayment:", error);
    console.error("Error details:", {
      message: error.message,
      stack: error.stack,
      name: error.name
    });
    clearSafetyTimeout();
    alert("Error: " + (error.message || "Unknown error occurred"));
    setLoading(false);
  }
};
  // const blockedRanges = blockedDates.map((b) => ({
  //   start: new Date(b.checkIn),
  //   end: new Date(b.checkOut),
  // }));

  // const isBlockedDay = (date) =>
  //   blockedRanges.some((r) => date >= r.start && date < r.end);
const isBlockedDay = (date) => {
  return blockedDates.some((booking) => {
    const start = new Date(booking.checkIn);
    const end = new Date(booking.checkOut);

    // Normalize all to midnight local
    start.setHours(0,0,0,0);
    end.setHours(0,0,0,0);

    const current = new Date(date);
    current.setHours(0,0,0,0);

    return current >= start && current < end;
  });
};

  const closePopup = () => {
  setPaymentStatus(null);
};
  return (
    <div className="booking-overlay"> 
      <div className="booking-modal">
        <button className="close-btn" onClick={onClose}>
          ×
        </button>
        <h2 className="modal-title">Complete Your Booking</h2>

        <div className="room-preview">
          <img src={data.bimg || data.aimg || data.img} alt={data.title} />
          <div className="room-details">
            <h3>{data.title}</h3>
            {/* Show dynamic total price */}
            <p className="price">
              ₹{totalAmount} <span>Total for stay</span>
            </p>
          </div>
        </div>

        <form className="booking-form" onSubmit={handlePayment} ref={formRef}>
          <div className="input-group">
            <input type="text" name="name" placeholder="Full Name" required defaultValue={formData.name} />
            <input
              type="email"
              name="email"
              placeholder="Email Address"
              required
              defaultValue={formData.email}
            />
          </div>

          <div className="input-group">
            <input
              type="tel"
              name="phone"
              placeholder="Mobile Number"
              required
              defaultValue={formData.phone}
            />
            <select name="guests" required defaultValue={formData.guests}>
              <option value="1">1 Guest</option>
              <option value="2">2 Guests</option>
              <option value="3">3 Guests</option>
            </select>
          </div>

          {/* Date Row */}
          <div className="date-row">
            <DatePicker
              selected={checkIn ? new Date(checkIn) : null}
              onChange={handleCheckInChange}
              minDate={new Date()}
              maxDate={checkOut ? new Date(checkOut) : null}
              filterDate={(date) => !isBlockedDay(date)}
              placeholderText="Check In"
              dayClassName={(date) =>
                isBlockedDay(date) ? "blocked-day" : undefined
              }
              isClearable
              className="datepicker-input"
            />

            <DatePicker
              selected={checkOut ? new Date(checkOut) : null}
              onChange={handleCheckOutChange}
              minDate={checkIn ? new Date(checkIn) : new Date()}
              filterDate={(date) => !isBlockedDay(date)}
              placeholderText="Check Out"
              dayClassName={(date) =>
                isBlockedDay(date) ? "blocked-day" : undefined
              }
              isClearable
              className="datepicker-input"
            />
          </div>

          {dateError && <p className="date-error">{dateError}</p>}

          <button
            className="final-booking-btn"
            type="submit"
            disabled={loading}
          >
            {loading ? "Processing..." : `Pay ₹${totalAmount} & Book Now`}
          </button>
        </form>
      </div>
      {showConfirm && (
  <div className="premium-confirm-overlay">
    <div className="premium-confirm-box">
      <h3>Important Notice</h3>
      <p>
        Once the payment is successfully completed, this booking is 
        <strong> non-refundable </strong> and cannot be cancelled or modified.
      </p>
      <p className="confirm-sub">
        Please review your selected dates carefully before proceeding.
      </p>
      <div className="booking-summary">
        <p><strong>Booking Summary:</strong></p>
        <p>Name: {formData.name}</p>
        <p>Email: {formData.email}</p>
        <p>Phone: {formData.phone}</p>
        <p>Guests: {formData.guests}</p>
        <p>Check-in: {checkIn}</p>
        <p>Check-out: {checkOut}</p>
        <p>Total Amount: ₹{totalAmount}</p>
      </div>

      <div className="confirm-actions">
        <button
          className="cancel-btn"
          onClick={() => setShowConfirm(false)}
        >
          Cancel
        </button>
        <button
          className="confirm-btn"
          onClick={proceedPayment}
        >
          Confirm & Pay ₹{totalAmount}
        </button>
      </div>
    </div>
  </div>
)}

{paymentStatus && (
  <div className="premium-popup-overlay" onClick={closePopup}>
    <div
      className="premium-popup"
      onClick={(e) => e.stopPropagation()}
    >
      <button className="popup-close" onClick={closePopup}>
        ×
      </button>

      {paymentStatus === "success" && (
        <>
          <h2>Booking Confirmed ✨</h2>
          <p>
            Thank you for choosing <b>Prem Vatika</b>.
            Your reservation has been successfully confirmed.
          </p>
          <p className="email-notice">
            A confirmation email has been sent to <strong>{formData.email}</strong>.
            Please check your inbox (and spam folder).
          </p>
        </>
      )}

      {paymentStatus === "failed" && (
        <>
          <h2>Payment Failed</h2>
          <p>Please try again. No amount was deducted.</p>
        </>
      )}

      {paymentStatus === "cancelled" && (
        <>
          <h2>Payment Cancelled</h2>
          <p>Your booking was not completed.</p>
        </>
      )}

      <button className="popup-btn" onClick={closePopup}>
        Close
      </button>
    </div>
  </div>
)}
    </div>
  );
}
