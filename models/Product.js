const mongoose = require('mongoose');

const trackingEntrySchema = new mongoose.Schema(
  {
    handledBy: String,           // "Alice (endUser)"
    status: String,              // "Created" / "Picked Up" / "Received" / "Delivered"
    note: String,                // optional extra note (e.g. "Barcode assigned: PRD-...")
    time: { type: Date, default: Date.now },
  },
  { _id: false }
);

const routeHopSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: String,                                       // snapshot at create time
    role: { type: String, enum: ['subDistributor', 'distributor', 'endUser'] },
    status: {
      type: String,
      enum: ['pending', 'received', 'delivered'],
      default: 'pending',
    },
    receivedAt: { type: Date, default: null },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    // Temporary id used by the sender to track the product BEFORE a barcode
    // is assigned. Always present.
    tempId: { type: String, required: true, unique: true },

    // Permanent barcode. Assigned the FIRST time a distributor takes custody.
    // Once set, it is never overwritten.
    barcode: { type: String, default: null, index: true, sparse: true },
    barcodeAssignedAt: { type: Date, default: null },
    barcodeAssignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    productName: { type: String, required: true, trim: true },
    imageUrl: { type: String, default: '' },

    // Original sender (could be endUser or distributor).
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // Whoever currently has the product.
    currentHolder: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // Multi-hop route (last entry = final receiver).
    route: { type: [routeHopSchema], default: [] },
    routeIndex: { type: Number, default: 0 },           // pointer to next pending hop

    status: {
      type: String,
      enum: ['Created', 'In Transit', 'Delivered'],
      default: 'Created',
    },

    // COD payment
    baseCodAmount: { type: Number, default: 0 },
    finalCodAmount: { type: Number, default: 0 },       // = base * max(1, subDistCount)
    paymentStatus: { type: String, enum: ['unpaid', 'paid'], default: 'unpaid' },

    // Dummy OTP shown to the sender, entered by final receiver.
    otp: { type: String, required: true },

    trackingHistory: { type: [trackingEntrySchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Product', productSchema);
