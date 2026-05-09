// Prototype backend entry point.
// Beginner-friendly: everything wired in this single file.

require('dotenv').config();

// On some Windows machines (and behind certain ISPs / VPNs) the system DNS
// resolver refuses SRV record lookups, which breaks `mongodb+srv://` URIs.
// Forcing Node to use public DNS (Google + Cloudflare) avoids this.
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const productRoutes = require('./routes/products');
const receiptRoutes = require('./routes/receipts');

const app = express();

// Middleware
app.use(cors());                          // allow frontend at :5173 to call us
app.use(express.json({ limit: '5mb' }));  // parse JSON bodies

// Health check
app.get('/', (req, res) => {
  res.json({ ok: true, message: 'Prototype API up' });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/products', productRoutes);
app.use('/api/receipts', receiptRoutes);

// Final fallback error handler. Keeps responses uniform.
app.use((err, req, res, _next) => {
  console.error('[error]', err.message);
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Server error' });
});

// Connect to Mongo, then start server
const PORT = process.env.PORT || 4000;
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI in .env');
  process.exit(1);
}

mongoose
  .connect(MONGODB_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('Mongo connection failed:', err.message);
    process.exit(1);
  });
