require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const multer = require('multer');
const csvtojson = require('csvtojson');
const fs = require('fs');
const path = require('path');

const app = express();

// 1. Security & Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type']
}));
app.use(express.json());
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later'
}));

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Static Folder for Serving Uploaded Images
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// 2. MongoDB Connection
const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 10000
    });
    console.log('✅ MongoDB connected successfully');
  } catch (err) {
    console.error('❌ MongoDB connection error:', err);
    process.exit(1);
  }
};
connectDB();

/* --------------------------------
✅ Define Schemas
-------------------------------- */
// Enhanced Holiday Schema
const holidayDetailsSchema = new mongoose.Schema({
  description: String,
  alsoCalled: String,
  significance: String,
  celebrations: String,
  observances: String,
  type: String,
  date: String,
  timeAndDate: String
});

const holidaySchema = new mongoose.Schema({
  date: { type: String, required: true },
  day: { type: String, required: true },
  name: { type: String, required: true },
  type: { type: String, default: 'National' },
  details: holidayDetailsSchema,
  year: { type: Number, required: true },
  isPublicHoliday: { type: Boolean, default: false }
});
const Holiday = mongoose.model("Holiday", holidaySchema);

// Common Schema for multiple collections
const commonSchema = new mongoose.Schema({
  title: String,
  image: String,
  description: String,
});

const ScrapedData = mongoose.model("ScrapedData", commonSchema);
const Cuisines = mongoose.model("Cuisines", commonSchema);
const Festivals = mongoose.model("Festivals", commonSchema);
const Art = mongoose.model("Art", commonSchema);

const poetProfileSchema = new mongoose.Schema({
  name: String,
  image: String,
  bio: String,
  readMore: String,  
});
const PoetProfile = mongoose.model("PoetProfile", poetProfileSchema, "poet_profiles");

// Festivals Calendar Schema
const festivalCalendarSchema = new mongoose.Schema({
  date: String,
  festival: String,
  month: String,
});
const FestivalCalendar = mongoose.model("FestivalCalendar", festivalCalendarSchema, "festivals_calendar");

// 3. Fallback Data for Holidays
function getDefaultHolidays(year) {
  return [{
    date: `Jan 1, ${year}`,
    day: new Date(year, 0, 1).toLocaleDateString('en-US', { weekday: 'long' }),
    name: "New Year's Day",
    type: "Observance",
    details: {
      description: "New Year's Day marks the beginning of a new calendar year",
      alsoCalled: "New Year's",
      significance: "Celebration of the new year",
      celebrations: "Fireworks, parties, special events",
      observances: "Public celebrations, family gatherings",
      type: "Public Holiday",
      date: `January 1, ${year}`,
      timeAndDate: "00:00"
    },
    year: parseInt(year),
    isPublicHoliday: false
  }];
}

// 4. Enhanced Scraper with Full Detail Description
const scrapeHolidays = async (year) => {
  try {
    const url = `https://www.timeanddate.com/holidays/pakistan/${year}`;
    const { data } = await axios.get(url, {
      headers: { 
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      },
      timeout: 20000
    });

    const $ = cheerio.load(data);
    const holidays = [];
    const rows = $('#holidays-table tbody tr');

    // Helper function to scrape holiday details
    const scrapeHolidayDetails = async (detailUrl) => {
      try {
        const { data: detailData } = await axios.get(`https://www.timeanddate.com${detailUrl}`, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          timeout: 15000
        });
        const $$ = cheerio.load(detailData);
        
        const details = {
          description: '',
          alsoCalled: '',
          significance: '',
          celebrations: '',
          observances: '',
          type: '',
          date: '',
          timeAndDate: ''
        };

        // Main description
        details.description = $$('div.article__content p').first().text().trim();

        // Facts table
        $$('table.facts tr').each((i, row) => {
          const th = $$(row).find('th').text().trim().toLowerCase();
          const td = $$(row).find('td').text().trim();
          
          if (th.includes('also called')) details.alsoCalled = td;
          else if (th.includes('significance')) details.significance = td;
          else if (th.includes('celebrations')) details.celebrations = td;
          else if (th.includes('observances')) details.observances = td;
          else if (th.includes('type')) details.type = td;
          else if (th.includes('date')) details.date = td;
        });

        // Time and date information
        details.timeAndDate = $$('div.holiday-header__content').text().trim();

        return details;
      } catch (err) {
        console.warn(`⚠️ Failed to fetch details from ${detailUrl}:`, err.message);
        return null;
      }
    };

    for (let i = 0; i < rows.length; i++) {
      const elem = rows[i];
      const date = $(elem).find('th').text().trim();
      const day = $(elem).find('td:nth-child(2)').text().trim();
      const name = $(elem).find('td:nth-child(3)').text().trim();
      const type = $(elem).find('td:nth-child(4)').text().trim() || 'National';
      const isPublicHoliday = $(elem).find('th').hasClass('c-flag');

      let details = null;
      const link = $(elem).find('td:nth-child(3) a').attr('href');

      if (link) {
        details = await scrapeHolidayDetails(link);
      }

      if (date && name) {
        holidays.push({
          date,
          day,
          name,
          type,
          details,
          year: parseInt(year),
          isPublicHoliday
        });
      }
    }

    return holidays.length > 0 ? holidays : getDefaultHolidays(year);
  } catch (error) {
    console.warn(`⚠️ Scraping failed for year ${year}, using fallback:`, error.message);
    return getDefaultHolidays(year);
  }
};

/* --------------------------------
✅ File Upload Configuration
-------------------------------- */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, "uploads/"));
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + "-" + file.originalname);
  },
});
const upload = multer({ storage: storage });

/* --------------------------------
✅ Image Upload API
-------------------------------- */
app.post("/api/upload-image", upload.single("image"), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "❌ No file uploaded!" });
    }
    res.json({
      message: "✅ Image uploaded successfully!",
      imageUrl: `/uploads/${req.file.filename}`,
    });
  } catch (error) {
    console.error("❌ Error uploading image:", error);
    res.status(500).json({ error: "❌ Image upload failed" });
  }
});

/* --------------------------------
✅ CSV Upload Middleware
-------------------------------- */
const uploadCSV = upload.single("file");

/* --------------------------------
✅ Generic CSV Upload Handler
-------------------------------- */
const uploadCSVData = async (req, res, Model, itemType) => {
  try {
    const filePath = req.file.path;
    const jsonArray = await csvtojson().fromFile(filePath);
    await Model.insertMany(jsonArray);
    fs.unlinkSync(filePath);
    res.json({ message: `✅ ${itemType} data uploaded successfully!` });
  } catch (error) {
    console.error(`❌ Error uploading ${itemType} CSV:`, error);
    res.status(500).json({ error: `❌ Error uploading ${itemType} CSV` });
  }
};

/* --------------------------------
✅ API Endpoints
-------------------------------- */

// Enhanced Holidays API with detailed information
app.get('/api/holidays', async (req, res) => {
  try {
    const { year = new Date().getFullYear(), refresh = 'false' } = req.query;

    if (isNaN(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ success: false, error: 'Invalid year parameter (2000–2100)' });
    }

    if (refresh.toLowerCase() !== 'true') {
      const cached = await Holiday.find({ year: parseInt(year) }).sort({ date: 1 });
      if (cached.length > 0) {
        return res.json({ success: true, data: cached, cached: true, message: 'From cache' });
      }
    }

    const holidays = await scrapeHolidays(year);
    await Holiday.deleteMany({ year: parseInt(year) });
    if (holidays.length > 0) await Holiday.insertMany(holidays);

    res.json({ 
      success: true, 
      data: holidays, 
      cached: false, 
      message: 'Freshly scraped with detailed information' 
    });
  } catch (err) {
    console.error('API Error:', err);
    res.status(500).json({ 
      success: false, 
      error: 'Internal Server Error', 
      message: err.message 
    });
  }
});

// Scraped Data APIs
app.post("/api/upload-scraped", uploadCSV, async (req, res) => uploadCSVData(req, res, ScrapedData, "Scraped Data"));
app.get("/api/data", async (req, res) => {
  try {
    const data = await ScrapedData.find();
    res.json(data);
  } catch (error) {
    console.error("❌ Error fetching scraped data:", error);
    res.status(500).json({ error: "❌ Error fetching scraped data" });
  }
});

// Cuisines APIs
app.post("/api/upload-cuisines", uploadCSV, async (req, res) => uploadCSVData(req, res, Cuisines, "Cuisines"));
app.get("/api/cuisines", async (req, res) => {
  try {
    const data = await Cuisines.find();
    res.json(data);
  } catch (error) {
    console.error("❌ Error fetching cuisines:", error);
    res.status(500).json({ error: "❌ Error fetching cuisines" });
  }
});

// Festivals APIs
app.post("/api/upload-festivals", uploadCSV, async (req, res) => uploadCSVData(req, res, Festivals, "Festivals"));
app.get("/api/festivals", async (req, res) => {
  try {
    const data = await Festivals.find();
    res.json(data);
  } catch (error) {
    console.error("❌ Error fetching festivals:", error);
    res.status(500).json({ error: "❌ Error fetching festivals" });
  }
});

// Festivals Calendar APIs
app.post("/api/upload-festival-calendar", uploadCSV, async (req, res) => uploadCSVData(req, res, FestivalCalendar, "Festival Calendar"));
app.get("/api/festival-calendar", async (req, res) => {
  try {
    const calendar = await FestivalCalendar.find().sort({ month: 1 });
    res.json(calendar);
  } catch (error) {
    console.error("❌ Error fetching festival calendar:", error);
    res.status(500).json({ error: "❌ Error fetching festival calendar" });
  }
});

// Art APIs
app.post("/api/upload-art", uploadCSV, async (req, res) => uploadCSVData(req, res, Art, "Art"));
app.get("/api/art", async (req, res) => {
  try {
    const data = await Art.find();
    res.json(data);
  } catch (error) {
    console.error("❌ Error fetching art data:", error);
    res.status(500).json({ error: "❌ Error fetching art data" });
  }
});

// Poet Profiles APIs
app.post("/api/upload-poets", uploadCSV, async (req, res) => uploadCSVData(req, res, PoetProfile, "Poet Profiles"));
app.get("/api/poets", async (req, res) => {
  try {
    const poets = await PoetProfile.find();
    res.json(poets);
  } catch (error) {
    console.error("❌ Error fetching poet profiles:", error);
    res.status(500).json({ error: "❌ Error fetching poet profiles" });
  }
});

app.get("/api/poets/:id", async (req, res) => {
  try {
    const poet = await PoetProfile.findById(req.params.id);
    if (!poet) {
      return res.status(404).json({ error: "❌ Poet not found!" });
    }
    res.json(poet);
  } catch (error) {
    console.error("❌ Error fetching poet profile:", error);
    res.status(500).json({ error: "❌ Error fetching poet profile" });
  }
});

// Export Scraped Data to CSV
app.get("/api/export", async (req, res) => {
  try {
    const data = await ScrapedData.find();
    const csvHeader = "title,image,description\n";
    const csvData = data.map(({ title, image, description }) => `${title},${image},${description}`).join("\n");

    const filePath = path.join(__dirname, "scraped_data.csv");
    fs.writeFileSync(filePath, csvHeader + csvData);
    res.download(filePath, "scraped_data.csv", () => fs.unlinkSync(filePath));
  } catch (error) {
    console.error("❌ Error exporting data:", error);
    res.status(500).json({ error: "❌ Error exporting data" });
  }
});

// Health Check
app.get('/api/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.json({ 
    status: 'OK', 
    database: dbStatus, 
    uptime: process.uptime(), 
    timestamp: new Date(),
    version: '1.2.0',
    features: ['holidays', 'festivals', 'poets', 'art', 'cuisines']
  });
});

// Test Endpoint
app.get('/api/test', (req, res) => {
  res.json({
    message: 'Server is working!',
    environment: process.env.NODE_ENV || 'development',
    port: process.env.PORT,
    timestamp: new Date()
  });
});

// 5. Fallbacks
app.use((req, res) => res.status(404).json({ 
  success: false, 
  error: 'Endpoint not found',
  availableEndpoints: [
    '/api/holidays',
    '/api/festivals',
    '/api/poets',
    '/api/art',
    '/api/cuisines',
    '/api/health',
    '/api/test'
  ]
}));

app.use((err, req, res, next) => {
  console.error('Server error:', err.stack);
  res.status(500).json({ 
    success: false, 
    error: 'Internal Server Error', 
    message: err.message,
    timestamp: new Date()
  });
});

// 6. Start Server
const PORT = process.env.PORT || 5001;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📅 Holidays API: http://localhost:${PORT}/api/holidays`);
  console.log(`🛡️ Health Check: http://localhost:${PORT}/api/health`);
});