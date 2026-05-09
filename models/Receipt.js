const mongoose = require('mongoose');

const receiptSchema = new mongoose.Schema(
  {
    productBarcode: String,         // PRD-... (or TMP-... if barcode was never assigned)
    productName: String,
    sender: String,                 // snapshot of sender's name
    receiver: String,               // snapshot of final receiver's name
    transporters: [String],         // names of sub-distributors / hops in order
    amount: Number,                 // finalCodAmount
    paymentStatus: { type: String, enum: ['paid', 'unpaid'], default: 'paid' },
    timestamp: { type: Date, default: Date.now },

    // refs (handy for filtering "my receipts" queries)
    senderId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    receiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    productId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Receipt', receiptSchema);
