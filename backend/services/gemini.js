const { GoogleGenAI, Type } = require("@google/genai");

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const round10 = (n) => Math.round(n / 10) * 10;

// ---------- 1. Numbers calculated in code (no AI) ----------
function calculateTargets(user) {
  const { age, gender, heightCm, weightKg, goal } = user;

  // BMR = calories your body burns at rest (Mifflin-St Jeor formula)
  const offset = gender === "male" ? 5 : gender === "female" ? -161 : -78;
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + offset;

  const maintenanceCalories = round10(bmr * 1.375); // light activity

  let targetCalories = maintenanceCalories;
  if (goal === "fat_loss" && age >= 18) targetCalories *= 0.85; // 15% less
  if (goal === "muscle_gain") targetCalories *= 1.1; // 10% more
  targetCalories = round10(Math.max(targetCalories, gender === "female" ? 1200 : 1500));

  // Protein: 1.4 to 1.8 g per kg of body weight
  const perKg = goal === "muscle_gain" ? 1.8 : goal === "fat_loss" ? 1.6 : 1.4;
  const proteinGrams = Math.min(Math.round(weightKg * perKg), 200);

  return { maintenanceCalories, targetCalories, proteinGrams };
}

// ---------- 2. Rules based on budget and diet ----------
function buildRules(user) {
  const workout = {
    zero: "Equipment budget is zero: ONLY home calisthenics and beginner bodyweight exercises. No gym machines, no dumbbells, no equipment at all.",
    low: "Minimal equipment: bodyweight plus at most resistance bands or a pull-up bar.",
    medium: "A basic gym is available: simple beginner machine and dumbbell exercises are fine.",
    high: "A full gym is available, but keep exercises beginner friendly.",
  };
  const diet = {
    vegan: "Strictly vegan: no milk, curd, paneer, ghee, eggs or meat. Use soya chunks, tofu, dal, chana, rajma, peanuts, sattu.",
    pure_veg: "Pure vegetarian: no eggs, meat or fish. Milk, curd and paneer are allowed.",
    eggetarian: "Eggetarian: eggs and vegetarian food only. No meat or fish.",
    non_veg: "Non-vegetarian: eggs, chicken and fish are allowed.",
  };
  const budget = {
    zero: "Diet budget is minimal: only the cheapest staples (dal, roti, rice, chana, peanuts, seasonal vegetables, soya chunks). No paneer, no supplements.",
    low: "Diet budget is low: dal, soya chunks, chana, peanuts, curd, milk, eggs if allowed. Paneer only sometimes.",
    medium: "Diet budget is medium: paneer, tofu, sprouts and chicken or fish (if the diet allows) are fine.",
    high: "Diet budget is high: any suitable Indian foods. Supplements are optional.",
  };
  return [workout[user.gymBudget], diet[user.dietType], budget[user.dietBudget]];
}

// ---------- 3. Prompt ----------
function buildPrompt(user, targets) {
  return `You are a beginner-friendly fitness coach for people in India.
Create a 7-day beginner workout plan and ONE typical day of meals.

USER: age ${user.age}, ${user.gender}, ${user.heightCm} cm, ${user.weightKg} kg, goal: ${user.goal.replace("_", " ")}

FIXED TARGETS (already calculated, do not change)
- Calories: about ${targets.targetCalories} kcal per day
- Protein: about ${targets.proteinGrams} g per day

RULES
${buildRules(user).map((r) => "- " + r).join("\n")}
- Use common Indian foods with home measures (1 roti, 1 katori dal, 2 eggs).
- Meals must add up close to the calorie and protein targets.
- Workout covers Monday to Sunday in order, with 2 rest days (isRestDay true, no exercises). Each session under 45 minutes.
- Keep notes short. No medical claims.`;
}

// ---------- 4. Strict JSON format for Gemini's answer ----------
const responseSchema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    workoutPlan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          day: { type: Type.STRING, enum: DAYS },
          focus: { type: Type.STRING },
          isRestDay: { type: Type.BOOLEAN },
          exercises: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                sets: { type: Type.INTEGER },
                reps: { type: Type.STRING },
              },
              required: ["name", "sets", "reps"],
            },
          },
        },
        required: ["day", "focus", "isRestDay", "exercises"],
      },
    },
    mealPlan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          meal: { type: Type.STRING },
          foods: { type: Type.ARRAY, items: { type: Type.STRING } },
          approxProteinGrams: { type: Type.INTEGER },
          approxCalories: { type: Type.INTEGER },
        },
        required: ["meal", "foods", "approxProteinGrams", "approxCalories"],
      },
    },
  },
  required: ["summary", "workoutPlan", "mealPlan"],
};

// ---------- 5. Protection for the free tier ----------
// Retry when Google is overloaded (503)
async function callWithRetry(fn, tries = 3) {
  for (let i = 1; i <= tries; i++) {
    try {
      return await fn();
    } catch (err) {
      if (err.status !== 503 || i === tries) throw err;
      await new Promise((r) => setTimeout(r, 3000 * i)); // wait 3s, then 6s
    }
  }
}

// Stop after N AI calls per day (all users together)
let capDay = "";
let capCount = 0;
function checkDailyCap() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== capDay) {
    capDay = today;
    capCount = 0;
  }
  if (capCount >= Number(process.env.MAX_AI_CALLS_PER_DAY || 100)) {
    throw Object.assign(new Error("Daily AI cap reached"), { status: 429 });
  }
  capCount++;
}

// ---------- 6. Call Gemini ----------
async function generatePlan(user, targets) {
  checkDailyCap();
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const response = await callWithRetry(() =>
    ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
      contents: buildPrompt(user, targets),
      config: { responseMimeType: "application/json", responseSchema, temperature: 0.4 },
    })
  );

  const plan = JSON.parse(response.text);

  // quick safety check on the answer
  if (!plan.workoutPlan || plan.workoutPlan.length !== 7 || !plan.mealPlan || plan.mealPlan.length < 3) {
    throw new Error("AI gave an incomplete plan");
  }
  return plan;
}

module.exports = { calculateTargets, generatePlan };