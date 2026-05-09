// One-shot admin seeder.  Run with:  node seedAdmin.js
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

const EMAIL = 'admin@proto.local';
const PASSWORD = 'admin123';

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  let user = await User.findOne({ email: EMAIL });
  if (user) {
    console.log('Admin already exists:', user.email);
  } else {
    user = await User.create({ name: 'Prototype Admin', email: EMAIL, password: PASSWORD, role: 'admin' });
    console.log('Created admin');
    console.log('  email   :', EMAIL);
    console.log('  password:', PASSWORD);
  }
  await mongoose.disconnect();
})();
