// Products: create, list mine, lookup by tempId/barcode, receive (intermediate hop),
// deliver (final hop with OTP).
//
// Custody-transfer flow:
//   sender ─▶ (route hops) ─▶ final receiver
//
// Each intermediate hop calls /receive when they take custody.
// The final hop calls /deliver with the OTP — this also marks payment paid
// and creates the receipt.
//
// Barcode rule:
//   - Always have a tempId (TMP-...)
//   - The first time a distributor takes custody, generate the official barcode (PRD-...)
//     and never overwrite it again.

const express = require('express');
const multer = require('multer');

const Product = require('../models/Product');
const Receipt = require('../models/Receipt');
const User = require('../models/User');
const authRequired = require('../middleware/auth');
const { tempId, barcode, otp6 } = require('../utils/ids');
const { uploadToImgBB } = require('../utils/imgbb');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// ---------- Helpers ----------

// If holder is a distributor and product has no barcode, assign one.
function assignBarcodeIfNeeded(product, holder) {
  if (!product.barcode && holder.role === 'distributor') {
    product.barcode = barcode();
    product.barcodeAssignedAt = new Date();
    product.barcodeAssignedBy = holder._id;
    return true;
  }
  return false;
}

function findByTempOrBarcode(idOrCode) {
  return Product.findOne({
    $or: [{ tempId: idOrCode }, { barcode: idOrCode }],
  });
}

// ---------- Routes ----------

// POST /api/products
// multipart/form-data:
//   image (file, optional)
//   productName, baseCodAmount
//   route (JSON string array of user ids, in order; last = final receiver)
router.post('/', authRequired, upload.single('image'), async (req, res, next) => {
  try {
    const { productName, baseCodAmount } = req.body;
    let route;
    try {
      route = JSON.parse(req.body.route || '[]');
    } catch (e) {
      return res.status(400).json({ error: 'route must be a JSON array of user IDs' });
    }

    if (!productName) return res.status(400).json({ error: 'productName is required' });
    if (!Array.isArray(route) || route.length === 0) {
      return res.status(400).json({ error: 'route must contain at least one user id' });
    }

    // Look up route users to snapshot names + roles, and validate they exist.
    const users = await User.find({ _id: { $in: route } }).select('name role');
    if (users.length !== route.length) {
      return res.status(400).json({ error: 'One or more route users not found' });
    }
    // Re-order to match the requested route (find may return different order).
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const orderedHops = route.map((id) => {
      const u = userMap.get(String(id));
      return { user: u._id, name: u.name, role: u.role, status: 'pending', receivedAt: null };
    });

    // Payment multiplier: base × max(1, # of subDistributor hops)
    const subDistCount = orderedHops.filter((h) => h.role === 'subDistributor').length;
    const base = Number(baseCodAmount) || 0;
    const finalCod = base * Math.max(1, subDistCount);

    // Optional image upload
    let imageUrl = '';
    if (req.file) {
      try {
        imageUrl = await uploadToImgBB(req.file.buffer);
      } catch (e) {
        console.error('ImgBB upload failed:', e.message);
        return res.status(502).json({ error: 'Image upload failed: ' + e.message });
      }
    }

    // Create product. If creator is already a distributor, assign barcode immediately.
    const product = new Product({
      tempId: tempId(),
      productName,
      imageUrl,
      sender: req.user._id,
      currentHolder: req.user._id,
      route: orderedHops,
      routeIndex: 0,
      status: 'Created',
      baseCodAmount: base,
      finalCodAmount: finalCod,
      otp: otp6(),
      trackingHistory: [
        {
          handledBy: `${req.user.name} (${req.user.role})`,
          status: 'Created',
          time: new Date(),
        },
      ],
    });

    if (req.user.role === 'distributor') {
      assignBarcodeIfNeeded(product, req.user);
      product.trackingHistory.push({
        handledBy: `${req.user.name} (distributor)`,
        status: 'Barcode assigned',
        note: product.barcode,
        time: new Date(),
      });
    }

    await product.save();
    res.status(201).json({ product, otp: product.otp });
  } catch (err) {
    next(err);
  }
});

// GET /api/products/mine
// Returns products where the current user is sender / currentHolder / a route hop / receiver.
router.get('/mine', authRequired, async (req, res, next) => {
  try {
    const uid = req.user._id;
    const products = await Product.find({
      $or: [
        { sender: uid },
        { currentHolder: uid },
        { 'route.user': uid },
      ],
    })
      .sort({ updatedAt: -1 })
      .populate('sender', 'name role')
      .populate('currentHolder', 'name role');
    res.json({ products });
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:idOrCode
// Lookup by tempId OR barcode.
router.get('/:idOrCode', authRequired, async (req, res, next) => {
  try {
    const product = await findByTempOrBarcode(req.params.idOrCode)
      .populate('sender', 'name role')
      .populate('currentHolder', 'name role')
      .populate('route.user', 'name role');
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json({ product });
  } catch (err) {
    next(err);
  }
});

// POST /api/products/:idOrCode/receive
// The next pending hop accepts custody.
router.post('/:idOrCode/receive', authRequired, async (req, res, next) => {
  try {
    const product = await findByTempOrBarcode(req.params.idOrCode);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    if (product.status === 'Delivered') {
      return res.status(400).json({ error: 'Product is already delivered' });
    }

    const hop = product.route[product.routeIndex];
    if (!hop) return res.status(400).json({ error: 'No more hops in route' });
    if (String(hop.user) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You are not the next hop in this route' });
    }
    // Final hop must use /deliver (with OTP). /receive is for intermediate hops.
    const isFinalHop = product.routeIndex === product.route.length - 1;
    if (isFinalHop) {
      return res.status(400).json({ error: 'Final receiver must use /deliver with OTP' });
    }

    // Update state.
    hop.status = 'received';
    hop.receivedAt = new Date();
    product.currentHolder = req.user._id;
    product.status = 'In Transit';

    const assigned = assignBarcodeIfNeeded(product, req.user);

    product.trackingHistory.push({
      handledBy: `${req.user.name} (${req.user.role})`,
      status: 'Received',
      time: new Date(),
    });
    if (assigned) {
      product.trackingHistory.push({
        handledBy: `${req.user.name} (distributor)`,
        status: 'Barcode assigned',
        note: product.barcode,
        time: new Date(),
      });
    }

    // Advance the pointer so the NEXT hop becomes the next pending one.
    product.routeIndex += 1;

    await product.save();
    res.json({ product, barcodeAssigned: assigned ? product.barcode : null });
  } catch (err) {
    next(err);
  }
});

// POST /api/products/:idOrCode/deliver
// Body: { otp }
// Final receiver verifies OTP, marks paid, creates receipt.
router.post('/:idOrCode/deliver', authRequired, async (req, res, next) => {
  try {
    const { otp } = req.body;
    if (!otp) return res.status(400).json({ error: 'OTP is required' });

    const product = await findByTempOrBarcode(req.params.idOrCode);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    if (product.status === 'Delivered') {
      return res.status(400).json({ error: 'Product is already delivered' });
    }

    const finalHop = product.route[product.route.length - 1];
    if (!finalHop) return res.status(400).json({ error: 'Route is empty' });
    if (String(finalHop.user) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the final receiver can deliver' });
    }
    if (product.routeIndex !== product.route.length - 1) {
      return res.status(400).json({ error: 'Earlier hops have not all received the product yet' });
    }
    if (String(otp) !== String(product.otp)) {
      return res.status(400).json({ error: 'OTP does not match' });
    }

    // Final-hop distributor case (Flow 2): assign barcode now if missing.
    const assigned = assignBarcodeIfNeeded(product, req.user);

    finalHop.status = 'delivered';
    finalHop.receivedAt = new Date();
    product.currentHolder = req.user._id;
    product.status = 'Delivered';
    product.paymentStatus = 'paid';

    product.trackingHistory.push({
      handledBy: `${req.user.name} (${req.user.role})`,
      status: 'Delivered',
      time: new Date(),
    });
    if (assigned) {
      product.trackingHistory.push({
        handledBy: `${req.user.name} (distributor)`,
        status: 'Barcode assigned',
        note: product.barcode,
        time: new Date(),
      });
    }

    await product.save();

    // Snapshot sender + transporters for the receipt.
    const senderUser = await User.findById(product.sender).select('name');
    const transporters = product.route
      .slice(0, -1)
      .map((h) => `${h.name} (${h.role})`);
    const receipt = await Receipt.create({
      productBarcode: product.barcode || product.tempId,
      productName: product.productName,
      sender: senderUser ? senderUser.name : '—',
      receiver: req.user.name,
      transporters,
      amount: product.finalCodAmount,
      paymentStatus: product.paymentStatus,
      timestamp: new Date(),
      senderId: product.sender,
      receiverId: req.user._id,
      productId: product._id,
    });

    res.json({ product, receipt });
  } catch (err) {
    next(err);
  }
});

// POST /api/products/:idOrCode/reship
// The current holder forwards the product to additional hops (the last hop
// becomes the new final receiver). Barcode is preserved (immutable rule).
// Resets payment for the new leg with the same base × max(1, subDistCount) formula.
router.post('/:idOrCode/reship', authRequired, async (req, res, next) => {
  try {
    let route;
    try {
      route = JSON.parse(req.body.route || '[]');
    } catch (e) {
      return res.status(400).json({ error: 'route must be a JSON array of user IDs' });
    }
    const baseAmount = Number(req.body.baseCodAmount || 0);

    if (!Array.isArray(route) || route.length === 0) {
      return res.status(400).json({ error: 'route must contain at least one user id' });
    }

    const product = await findByTempOrBarcode(req.params.idOrCode);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    if (String(product.currentHolder) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the current holder can re-ship' });
    }
    if (product.status !== 'Delivered') {
      return res
        .status(400)
        .json({ error: 'Product can only be re-shipped after delivery to you is complete' });
    }

    // Resolve new hop users.
    const users = await User.find({ _id: { $in: route } }).select('name role');
    if (users.length !== route.length) {
      return res.status(400).json({ error: 'One or more route users not found' });
    }
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const newHops = route.map((id) => {
      const u = userMap.get(String(id));
      return { user: u._id, name: u.name, role: u.role, status: 'pending', receivedAt: null };
    });

    const subDistCount = newHops.filter((h) => h.role === 'subDistributor').length;
    const finalCod = baseAmount * Math.max(1, subDistCount);

    // Append the new hops; pointer moves to the first newly-added hop.
    const startIndex = product.route.length;
    product.route.push(...newHops);
    product.routeIndex = startIndex;
    product.status = 'In Transit';
    product.paymentStatus = 'unpaid';
    product.baseCodAmount = baseAmount;
    product.finalCodAmount = finalCod;
    product.otp = otp6();

    product.trackingHistory.push({
      handledBy: `${req.user.name} (${req.user.role})`,
      status: 'Re-shipped',
      note: `Forwarded to ${newHops.map((h) => `${h.name} (${h.role})`).join(' → ')}`,
      time: new Date(),
    });

    await product.save();
    res.json({ product, otp: product.otp });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
