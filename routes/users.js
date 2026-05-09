// User listing — used by frontend dropdowns when building a route.
const express = require('express');
const User = require('../models/User');
const authRequired = require('../middleware/auth');

const router = express.Router();

// GET /api/users?role=subDistributor
// Any authenticated user can list other users (filterable by role).
router.get('/', authRequired, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.role) filter.role = req.query.role;

    const users = await User.find(filter).select('name email role').sort({ name: 1 });
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
