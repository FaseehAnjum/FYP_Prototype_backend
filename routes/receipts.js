// Receipts: list mine and view a single receipt.
const express = require('express');
const Receipt = require('../models/Receipt');
const authRequired = require('../middleware/auth');

const router = express.Router();

// GET /api/receipts/mine
// Receipts where I'm sender or receiver. (Admin sees all.)
router.get('/mine', authRequired, async (req, res, next) => {
  try {
    const filter =
      req.user.role === 'admin'
        ? {}
        : { $or: [{ senderId: req.user._id }, { receiverId: req.user._id }] };
    const receipts = await Receipt.find(filter).sort({ createdAt: -1 });
    res.json({ receipts });
  } catch (err) {
    next(err);
  }
});

// GET /api/receipts/:id
router.get('/:id', authRequired, async (req, res, next) => {
  try {
    const receipt = await Receipt.findById(req.params.id);
    if (!receipt) return res.status(404).json({ error: 'Receipt not found' });

    // Non-admins can only view their own receipts.
    const mine =
      String(receipt.senderId) === String(req.user._id) ||
      String(receipt.receiverId) === String(req.user._id);
    if (req.user.role !== 'admin' && !mine) {
      return res.status(403).json({ error: 'Not allowed' });
    }
    res.json({ receipt });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
