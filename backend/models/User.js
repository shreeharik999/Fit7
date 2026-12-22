const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    age: { type: Number, required: true, min: 14, max: 80 },
    gender: { type: String, enum: ["male", "female", "other"], required: true },
    heightCm: { type: Number, required: true, min: 100, max: 250 },
    weightKg: { type: Number, required: true, min: 30, max: 250 },
    goal: { type: String, enum: ["fat_loss", "muscle_gain", "general_fitness"], required: true },
    dietType: { type: String, enum: ["vegan", "pure_veg", "eggetarian", "non_veg"], required: true },
    dietBudget: { type: String, enum: ["zero", "low", "medium", "high"], default: "low" },
    gymBudget: { type: String, enum: ["zero", "low", "medium", "high"], default: "zero" },

    // AI result is saved here, so opening the dashboard costs 0 AI tokens
    targets: { type: Object, default: null },
    plan: { type: Object, default: null },
    lastPlanGeneratedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);