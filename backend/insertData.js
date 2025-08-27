const mongoose = require("mongoose");
const csvtojson = require("csvtojson");
const fs = require("fs");
require("dotenv").config();

mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

const db = mongoose.connection;
db.on("error", console.error.bind(console, "MongoDB connection error:"));
db.once("open", async () => {
  console.log("Connected to MongoDB");

  const DataSchema = new mongoose.Schema({}, { strict: false });
  const DataModel = mongoose.model("Festival", DataSchema);

  try {
    const jsonArray = await csvtojson().fromFile("cleaned_holidify.csv");

    await DataModel.insertMany(jsonArray);
    console.log("Data inserted successfully");
    mongoose.connection.close();
  } catch (error) {
    console.error("Error inserting data:", error);
    mongoose.connection.close();
  }
});
