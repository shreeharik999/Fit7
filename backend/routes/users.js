const router = require("express").Router();
const User = require("../models/User");
const { calculateTargets, generatePlan } = require("../services/gemini");

const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 1 new plan per 7 days

// create a user
router.post("/", async (req, res) => {
  try {
    const user = await User.create(req.body);
    res.status(201).json(user);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "This email is already registered." });
    res.status(400).json({ message: err.message });
  }
});

// get one user with the saved plan (dashboard, 0 AI tokens)
router.get("/:id", async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(user);
  } catch {
    res.status(404).json({ message: "User not found" });
  }
});

// generate a new AI plan and save it
router.post("/:id/plan", async (req, res) => {
  try {
    // Reserve this week's slot first (one atomic update, blocks double clicks).
    // Returns the user as it was BEFORE the update.
    const cutoff = new Date(Date.now() - COOLDOWN_MS);
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, $or: [{ lastPlanGeneratedAt: null }, { lastPlanGeneratedAt: { $lte: cutoff } }] },
      { lastPlanGeneratedAt: new Date() }
    );

    if (!user) {
      const existing = await User.findById(req.params.id);
      if (!existing) return res.status(404).json({ message: "User not found" });
      const next = new Date(existing.lastPlanGeneratedAt.getTime() + COOLDOWN_MS);
      return res.status(429).json({
        message: `You can generate a new plan after ${next.toDateString()}.`,
        nextAllowedAt: next,
      });
    }

    try {
      const targets = calculateTargets(user); // numbers from code
      const plan = await generatePlan(user, targets); // meals and workout from AI
      await User.updateOne({ _id: user._id }, { targets, plan });
      res.json({ targets, plan });
    } catch (err) {
      // AI failed, so give the weekly slot back
      await User.updateOne({ _id: user._id }, { lastPlanGeneratedAt: user.lastPlanGeneratedAt });
      throw err;
    }
  } catch (err) {
    if (err.name === "CastError") return res.status(404).json({ message: "User not found" });
    if (err.status === 429) return res.status(429).json({ message: "AI is busy. Please try again later." });
    if (err.status === 503) return res.status(503).json({ message: "AI is overloaded. Try again in a minute." });
    console.error(err.message);
    res.status(500).json({ message: "Could not generate plan" });
  }
});

module.exports = router;