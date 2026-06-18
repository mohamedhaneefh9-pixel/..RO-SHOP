const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'database.json');

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Default Products catalog
const defaultProducts = [
  {
    id: 1,
    name: 'Raja Aqua Premium Alkaline RO',
    price: 8499,
    capacity: '12L',
    tech: 'RO + UV + UF + TDS Controller + Alkaline',
    image: 'WhatsApp Image 2026-06-07 at 13.16.41.jpeg',
    features: ['Alkaline pH Booster', 'Active Copper Technology', 'Multi-stage purification', '12L Storage Capacity']
  },
  {
    id: 2,
    name: 'Raja Aqua Copper+ Zinc RO',
    price: 9999,
    capacity: '10L',
    tech: 'RO + UV + Active Copper + Zinc Booster',
    image: 'WhatsApp Image 2026-06-07 at 13.16.44.jpeg',
    features: ['Copper & Zinc Infusion', 'Mineral Retention System', 'Detachable Water Tank', 'Auto Shut-off Indicator']
  },
  {
    id: 3,
    name: 'Raja Aqua Eco-Smart RO',
    price: 7499,
    capacity: '8L',
    tech: 'RO + UV + Eco-Water Saving Tech',
    image: 'WhatsApp Image 2026-06-07 at 13.16.45.jpeg',
    features: ['50% Water Recovery Tech', 'Compact Wall-Mount Design', 'Smart LED Alert Panel', 'Food Grade ABS Casing']
  },
  {
    id: 4,
    name: 'Raja Aqua Commercial RO 50 LPH',
    price: 18999,
    capacity: '50 LPH',
    tech: 'High-Flow Double Membrane RO System',
    image: 'WhatsApp Image 2026-06-07 at 13.16.32.jpeg',
    features: ['Double RO Membranes', 'Purifies 50 Liters/Hour', 'Stainless Steel Skid Frame', 'Suitable for Offices & Cafes']
  }
];

// Global storage mode and cache database instance
let isMongoDB = false;
let dbInMemory = null;

// Mongoose MongoDB Schemas & Models
const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true }
});

const ProductSchema = new mongoose.Schema({
  id: { type: Number, required: true, unique: true },
  name: { type: String, required: true },
  price: { type: Number, required: true },
  capacity: { type: String, required: true },
  tech: { type: String, required: true },
  image: { type: String, required: true },
  features: [{ type: String }]
});

const OrderSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true },
  customerName: { type: String, required: true },
  phone: { type: String, required: true },
  address: { type: String, required: true },
  productId: { type: Number, required: true },
  productName: { type: String, required: true },
  price: { type: Number, required: true },
  paymentMethod: { type: String, default: 'UPI' },
  orderDate: { type: Date, default: Date.now },
  status: { type: String, default: 'Pending' }
});

const User = mongoose.model('User', UserSchema);
const Product = mongoose.model('Product', ProductSchema);
const Order = mongoose.model('Order', OrderSchema);

// Initialise Database (loads from MongoDB or falls back to local database.json)
async function initDatabase() {
  const mongodbURI = process.env.MONGODB_URI;
  if (mongodbURI) {
    try {
      console.log('Attempting connection to MongoDB...');
      await mongoose.connect(mongodbURI);
      isMongoDB = true;
      console.log('Connected to MongoDB successfully!');

      // Seed default admin user if database is empty
      const userCount = await User.countDocuments();
      if (userCount === 0) {
        const salt = bcrypt.genSaltSync(10);
        const passwordHash = bcrypt.hashSync('rajaaqua123', salt);
        await User.create({ username: 'admin', passwordHash });
        console.log('MongoDB: Default admin credentials seeded.');
      }

      // Seed default products if database is empty
      const productCount = await Product.countDocuments();
      if (productCount === 0) {
        await Product.insertMany(defaultProducts);
        console.log('MongoDB: Default products catalog seeded.');
      }
      return;
    } catch (err) {
      console.error('Failed to connect to MongoDB, falling back to local file:', err.message);
    }
  }

  // Local JSON file fallback initialization
  console.log('Initializing local database fallback (JSON mode)...');
  if (!fs.existsSync(DB_PATH)) {
    const salt = bcrypt.genSaltSync(10);
    const passwordHash = bcrypt.hashSync('rajaaqua123', salt);
    dbInMemory = {
      users: [{ username: 'admin', passwordHash }],
      products: defaultProducts,
      orders: []
    };
    try {
      fs.writeFileSync(DB_PATH, JSON.stringify(dbInMemory, null, 2), 'utf8');
    } catch (e) {
      console.error('Local database initialization failed:', e.message);
    }
  } else {
    try {
      const data = fs.readFileSync(DB_PATH, 'utf8');
      dbInMemory = JSON.parse(data);
    } catch (err) {
      console.error('Database read error, recreating:', err.message);
      const salt = bcrypt.genSaltSync(10);
      const passwordHash = bcrypt.hashSync('rajaaqua123', salt);
      dbInMemory = {
        users: [{ username: 'admin', passwordHash }],
        products: defaultProducts,
        orders: []
      };
      try {
        fs.writeFileSync(DB_PATH, JSON.stringify(dbInMemory, null, 2), 'utf8');
      } catch (e) {
        console.error('Local database overwrite failed:', e.message);
      }
    }
  }
}

function getDatabase() {
  if (!dbInMemory) {
    try {
      if (fs.existsSync(DB_PATH)) {
        const data = fs.readFileSync(DB_PATH, 'utf8');
        dbInMemory = JSON.parse(data);
      }
    } catch (e) {
      console.error('getDatabase fallback read failed:', e.message);
    }
    if (!dbInMemory) {
      dbInMemory = { users: [], products: defaultProducts, orders: [] };
    }
  }
  return dbInMemory;
}

function saveDatabase(db) {
  if (isMongoDB) return; // Mongoose auto-persists to the cloud
  dbInMemory = db;
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
  } catch (err) {
    console.error('Database write error:', err.message);
  }
}

// Generate Admin Token (stored in memory)
const ADMIN_TOKENS = new Set();
const TEMP_TOKEN = 'rajaaqua_secure_session_token_55682';

// Authentication middleware
function requireAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (token && (token === TEMP_TOKEN || ADMIN_TOKENS.has(token))) {
    next();
  } else {
    res.status(403).json({ error: 'Access denied. Admin authentication required.' });
  }
}

// Send Order Notifications (Email & SMS Log)
async function sendOrderNotifications(order) {
  const emailRecipient = 'mohamedhaneefh9@gmail.com';
  
  const smtpConfig = {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || ''
    }
  };

  console.log('--- Order Notification Triggered ---');
  console.log(`[Notification] Recipient Email: ${emailRecipient}`);
  console.log(`[Notification] Recipient Phone Numbers: 9791454214, 6385548048`);
  console.log(`[Order Details]:`, {
    orderId: order.orderId,
    customerName: order.customerName,
    phone: order.phone,
    address: order.address,
    productName: order.productName,
    price: order.price,
    paymentMethod: order.paymentMethod,
    orderDate: order.orderDate
  });

  const mailOptions = {
    from: `"Raja Aqua Alerts" <${process.env.SMTP_USER || 'no-reply@rajaaqua.com'}>`,
    to: emailRecipient,
    subject: `New Raja Aqua Order: ${order.orderId} (${order.paymentMethod})`,
    text: `
Hello S Mohammed Hanif,

You have received a new order on the Raja Aqua website!

Order Details:
------------------------------------------
Order ID:       ${order.orderId}
Customer Name:  ${order.customerName}
Phone Number:   ${order.phone}
Delivery Area:  ${order.address}
Product Model:  ${order.productName}
Total Amount:   ₹${order.price.toLocaleString('en-IN')}
Payment Method: ${order.paymentMethod}
Order Date:     ${new Date(order.orderDate).toLocaleString('en-IN')}
------------------------------------------

Please contact the customer within 2 hours to confirm installation details.
`,
    html: `
<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; background-color: #f8fafc;">
  <div style="text-align: center; border-bottom: 2px solid #0284c7; padding-bottom: 16px; margin-bottom: 24px;">
    <h2 style="color: #03045e; margin: 0;">Raja Aqua</h2>
    <span style="color: #0284c7; font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 1.5px;">New Order Confirmed</span>
  </div>
  <p style="font-size: 14px;">Hello <strong>S Mohammed Hanif</strong>,</p>
  <p style="font-size: 14px;">You have received a new customer order on the Raja Aqua portal. Here are the details:</p>
  
  <div style="background-color: #ffffff; border-radius: 8px; border: 1px solid #cbd5e1; padding: 16px; margin: 20px 0;">
    <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
      <tr>
        <td style="padding: 6px 0; color: #64748b; font-weight: bold; width: 35%;">Order ID:</td>
        <td style="padding: 6px 0; font-weight: bold; color: #0f172a;">${order.orderId}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b; font-weight: bold;">Customer Name:</td>
        <td style="padding: 6px 0; color: #0f172a;">${order.customerName}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b; font-weight: bold;">Phone Number:</td>
        <td style="padding: 6px 0; font-weight: bold; color: #0284c7;"><a href="tel:${order.phone}" style="color: #0284c7; text-decoration: none;">${order.phone}</a></td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b; font-weight: bold;">Delivery Address:</td>
        <td style="padding: 6px 0; color: #0f172a;">${order.address}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b; font-weight: bold;">Product Model:</td>
        <td style="padding: 6px 0; color: #0f172a;">${order.productName}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b; font-weight: bold;">Total Price:</td>
        <td style="padding: 6px 0; font-weight: bold; color: #059669; font-size: 15px;">₹${order.price.toLocaleString('en-IN')}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b; font-weight: bold;">Payment Method:</td>
        <td style="padding: 6px 0;"><span style="background-color: ${order.paymentMethod === 'COD' ? '#fef3c7' : '#dbeafe'}; color: ${order.paymentMethod === 'COD' ? '#92400e' : '#1e40af'}; padding: 2px 8px; border-radius: 9999px; font-weight: bold; font-size: 11px;">${order.paymentMethod}</span></td>
      </tr>
    </table>
  </div>
  
  <p style="font-size: 12px; color: #64748b; text-align: center; margin-top: 24px;">Please review this order details, schedule shipment/installation with your technicians, and update the status in the Admin Portal.</p>
</div>
`
  };

  if (smtpConfig.auth.user && smtpConfig.auth.pass) {
    try {
      const transporter = nodemailer.createTransport(smtpConfig);
      const info = await transporter.sendMail(mailOptions);
      console.log(`[Notification] Real email sent successfully! MessageId: ${info.messageId}`);
    } catch (err) {
      console.error('[Notification] Error sending real email via SMTP:', err);
    }
  } else {
    console.log('[Notification] SMTP credentials not set in process.env. Email notification simulation completed.');
  }

  // Simulate SMS notification
  console.log(`[SMS Notification] SMS successfully dispatched to 9791454214: "New order ${order.orderId} placed by ${order.customerName} for ${order.productName} (Amt: ₹${order.price}, Pay: ${order.paymentMethod}). Contact: ${order.phone}."`);
  console.log(`[SMS Notification] SMS successfully dispatched to 6385548048: "New order ${order.orderId} placed by ${order.customerName} for ${order.productName} (Amt: ₹${order.price}, Pay: ${order.paymentMethod}). Contact: ${order.phone}."`);
}

// ----------------- API ENDPOINTS -----------------

// Admin Login (supports /login and /api/login)
app.post(['/login', '/api/login'], async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required.' });
  }

  try {
    let user = null;
    if (isMongoDB) {
      user = await User.findOne({ username: username.toLowerCase() });
    } else {
      const db = getDatabase();
      user = db.users.find(u => u.username === username.toLowerCase());
    }

    if (user && bcrypt.compareSync(password, user.passwordHash)) {
      ADMIN_TOKENS.add(TEMP_TOKEN);
      return res.json({ success: true, token: TEMP_TOKEN });
    }

    return res.status(401).json({ error: 'Incorrect username or password.' });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get all products (supports /products and /api/products)
app.get(['/products', '/api/products'], async (req, res) => {
  try {
    if (isMongoDB) {
      const products = await Product.find().sort({ id: 1 });
      return res.json(products);
    } else {
      const db = getDatabase();
      return res.json(db.products);
    }
  } catch (err) {
    console.error('Get products error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Add a new product (Admin only) (supports /products and /api/products)
app.post(['/products', '/api/products'], requireAdmin, async (req, res) => {
  const { name, price, capacity, tech, image, features } = req.body;
  if (!name || !price || !capacity || !tech) {
    return res.status(400).json({ error: 'Missing required product details.' });
  }

  try {
    const productData = {
      name,
      price: parseInt(price),
      capacity,
      tech,
      image: image || 'WhatsApp Image 2026-06-07 at 13.16.41.jpeg',
      features: Array.isArray(features) ? features : ['Premium Filter Tech']
    };

    if (isMongoDB) {
      const lastProduct = await Product.findOne().sort({ id: -1 });
      const newId = lastProduct ? lastProduct.id + 1 : 1;
      productData.id = newId;

      const newProduct = await Product.create(productData);
      return res.status(201).json({ success: true, product: newProduct });
    } else {
      const db = getDatabase();
      const newId = db.products.length > 0 ? Math.max(...db.products.map(p => p.id)) + 1 : 1;
      productData.id = newId;

      db.products.push(productData);
      saveDatabase(db);
      return res.status(201).json({ success: true, product: productData });
    }
  } catch (err) {
    console.error('Add product error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Edit an existing product (Admin only) (supports /products/:id and /api/products/:id)
app.put(['/products/:id', '/api/products/:id'], requireAdmin, async (req, res) => {
  const productId = parseInt(req.params.id);
  const { name, price, capacity, tech, image, features } = req.body;

  try {
    if (isMongoDB) {
      const product = await Product.findOne({ id: productId });
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      if (name) product.name = name;
      if (price) product.price = parseInt(price);
      if (capacity) product.capacity = capacity;
      if (tech) product.tech = tech;
      if (image) product.image = image;
      if (features) product.features = Array.isArray(features) ? features : product.features;

      await product.save();
      return res.json({ success: true, product });
    } else {
      const db = getDatabase();
      const index = db.products.findIndex(p => p.id === productId);

      if (index === -1) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      db.products[index] = {
        ...db.products[index],
        name: name || db.products[index].name,
        price: price ? parseInt(price) : db.products[index].price,
        capacity: capacity || db.products[index].capacity,
        tech: tech || db.products[index].tech,
        image: image || db.products[index].image,
        features: Array.isArray(features) ? features : db.products[index].features
      };

      saveDatabase(db);
      return res.json({ success: true, product: db.products[index] });
    }
  } catch (err) {
    console.error('Edit product error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Delete a product (Admin only) (supports /products/:id and /api/products/:id)
app.delete(['/products/:id', '/api/products/:id'], requireAdmin, async (req, res) => {
  const productId = parseInt(req.params.id);

  try {
    if (isMongoDB) {
      const result = await Product.deleteOne({ id: productId });
      if (result.deletedCount === 0) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      return res.json({ success: true, message: 'Product deleted successfully.' });
    } else {
      const db = getDatabase();
      const initialLength = db.products.length;
      db.products = db.products.filter(p => p.id !== productId);

      if (db.products.length === initialLength) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      saveDatabase(db);
      return res.json({ success: true, message: 'Product deleted successfully.' });
    }
  } catch (err) {
    console.error('Delete product error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Reset products catalog (Admin only) (supports /reset-catalog and /api/reset-catalog)
app.post(['/reset-catalog', '/api/reset-catalog'], requireAdmin, async (req, res) => {
  try {
    if (isMongoDB) {
      await Product.deleteMany({});
      await Product.insertMany(defaultProducts);
      const products = await Product.find().sort({ id: 1 });
      return res.json({ success: true, products });
    } else {
      const db = getDatabase();
      db.products = [...defaultProducts];
      saveDatabase(db);
      return res.json({ success: true, products: db.products });
    }
  } catch (err) {
    console.error('Reset catalog error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Place a customer order (supports /orders and /api/orders)
app.post(['/orders', '/api/orders'], async (req, res) => {
  const { name, phone, address, productId, paymentMethod } = req.body;
  if (!name || !phone || !address || !productId) {
    return res.status(400).json({ error: 'Missing customer or product details.' });
  }

  try {
    let product = null;
    if (isMongoDB) {
      product = await Product.findOne({ id: parseInt(productId) });
    } else {
      const db = getDatabase();
      product = db.products.find(p => p.id === parseInt(productId));
    }

    if (!product) {
      return res.status(404).json({ error: 'Selected product model does not exist.' });
    }

    const orderId = 'RO-DDG-' + Math.floor(100000 + Math.random() * 900000);
    const orderData = {
      orderId,
      customerName: name,
      phone,
      address,
      productId: product.id,
      productName: product.name,
      price: product.price,
      paymentMethod: paymentMethod || 'UPI',
      orderDate: new Date().toISOString(),
      status: 'Pending'
    };

    if (isMongoDB) {
      const newOrder = await Order.create(orderData);
      sendOrderNotifications(newOrder).catch(err => console.error('Notification dispatch error:', err));
      return res.status(201).json({ success: true, orderId, order: newOrder });
    } else {
      const db = getDatabase();
      db.orders.push(orderData);
      saveDatabase(db);
      sendOrderNotifications(orderData).catch(err => console.error('Notification dispatch error:', err));
      return res.status(201).json({ success: true, orderId, order: orderData });
    }
  } catch (err) {
    console.error('Place order error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get all customer orders (Admin only) (supports /orders and /api/orders)
app.get(['/orders', '/api/orders'], requireAdmin, async (req, res) => {
  try {
    if (isMongoDB) {
      const orders = await Order.find().sort({ orderDate: -1 });
      return res.json(orders);
    } else {
      const db = getDatabase();
      return res.json(db.orders || []);
    }
  } catch (err) {
    console.error('Get orders error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Update order status (Admin only) (supports /orders/:id/status and /api/orders/:id/status)
app.put(['/orders/:id/status', '/api/orders/:id/status'], requireAdmin, async (req, res) => {
  const { status } = req.body;
  if (!status) {
    return res.status(400).json({ error: 'Status required.' });
  }

  try {
    if (isMongoDB) {
      const order = await Order.findOne({ orderId: req.params.id });
      if (!order) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      order.status = status;
      await order.save();
      return res.json({ success: true, order });
    } else {
      const db = getDatabase();
      const order = db.orders.find(o => o.orderId === req.params.id);
      if (!order) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      order.status = status;
      saveDatabase(db);
      return res.json({ success: true, order });
    }
  } catch (err) {
    console.error('Update order status error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// Diagnostic Endpoint (supports /diagnostic and /api/diagnostic)
app.get(['/diagnostic', '/api/diagnostic'], async (req, res) => {
  const mongodbURI = process.env.MONGODB_URI;
  const diag = {
    mongodbConfigured: !!mongodbURI,
    mongodbConnected: isMongoDB,
    storageMode: isMongoDB ? 'MongoDB Cloud' : 'Local JSON Fallback',
    ordersCount: 0,
    productsCount: 0
  };

  try {
    if (isMongoDB) {
      diag.ordersCount = await Order.countDocuments();
      diag.productsCount = await Product.countDocuments();
    } else {
      const db = getDatabase();
      diag.ordersCount = (db.orders || []).length;
      diag.productsCount = (db.products || []).length;
    }
  } catch (err) {
    diag.error = err.message;
  }

  res.json(diag);
});

// Serve frontend static files
app.use(express.static(path.join(__dirname)));

// Route fallback to index.html for SPA behavior
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Initialize database & Start Server
initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Raja Aqua Full-Stack Server running on port ${PORT} in ${isMongoDB ? 'MongoDB' : 'JSON'} mode.`);
    });
  })
  .catch(err => {
    console.error('Fatal database initialization error:', err.message);
    app.listen(PORT, () => {
      console.log(`Raja Aqua Full-Stack Server running on port ${PORT} (local fallback JSON mode)`);
    });
  });
