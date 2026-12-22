import { useEffect, useState } from "react";
import axios from "axios";

// On your PC this is localhost. When live, set VITE_API_URL to your backend URL.
const API = (import.meta.env.VITE_API_URL || "http://localhost:5000") + "/api/users";

const emptyForm = {
  name: "",
  email: "",
  age: "",
  heightCm: "",
  weightKg: "",
  gender: "male",
  goal: "fat_loss",
  dietType: "pure_veg",
  dietBudget: "low",
  gymBudget: "zero",
};

const inputs = [
  ["name", "Name", "text"],
  ["email", "Email", "email"],
  ["age", "Age", "number"],
  ["heightCm", "Height (cm)", "number"],
  ["weightKg", "Weight (kg)", "number"],
];

const selects = [
  ["gender", "Gender", ["male", "female", "other"]],
  ["goal", "Goal", ["fat_loss", "muscle_gain", "general_fitness"]],
  ["dietType", "Diet type", ["vegan", "pure_veg", "eggetarian", "non_veg"]],
  ["dietBudget", "Diet budget", ["zero", "low", "medium", "high"]],
  ["gymBudget", "Gym budget (zero = home workouts)", ["zero", "low", "medium", "high"]],
];

const box = "w-full p-2 rounded bg-gray-800 border border-gray-700";
const card = "p-4 mb-3 rounded bg-gray-800";
const tile = "p-4 rounded bg-gray-800";

// shows the saved plan
function PlanView({ plan, targets }) {
  return (
    <div>
      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className={tile}>
          <p className="text-2xl font-bold text-green-400">{targets.proteinGrams}g</p>
          <p className="text-xs text-gray-400">Protein / day</p>
        </div>
        <div className={tile}>
          <p className="text-2xl font-bold text-green-400">{targets.targetCalories}</p>
          <p className="text-xs text-gray-400">Calories / day</p>
        </div>
        <div className={tile}>
          <p className="text-2xl font-bold text-gray-300">{targets.maintenanceCalories}</p>
          <p className="text-xs text-gray-400">Maintenance</p>
        </div>
      </div>

      <p className="mb-4 text-gray-300">{plan.summary}</p>

      <h2 className="text-xl font-bold mb-2">Workout (7 days)</h2>
      {plan.workoutPlan.map((d) => (
        <div key={d.day} className={card}>
          <p className="font-bold text-green-400">
            {d.day}: {d.isRestDay ? "Rest day" : d.focus}
          </p>
          {!d.isRestDay &&
            d.exercises.map((e, i) => (
              <p key={i} className="text-sm text-gray-300">
                • {e.name} — {e.sets} x {e.reps}
              </p>
            ))}
        </div>
      ))}

      <h2 className="text-xl font-bold mt-6 mb-2">Daily meals</h2>
      {plan.mealPlan.map((m, i) => (
        <div key={i} className={card}>
          <p className="font-bold text-green-400">{m.meal}</p>
          <p className="text-sm text-gray-300">{m.foods.join(", ")}</p>
          <p className="text-xs text-gray-500">
            ~{m.approxProteinGrams}g protein · ~{m.approxCalories} kcal
          </p>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [userId, setUserId] = useState(localStorage.getItem("gymUserId"));
  const [user, setUser] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // load the saved user + plan (costs 0 AI tokens)
  const loadUser = async (id) => {
    try {
      const res = await axios.get(`${API}/${id}`);
      setUser(res.data);
    } catch {
      localStorage.removeItem("gymUserId");
      setUserId(null);
    }
  };

  useEffect(() => {
    if (userId) loadUser(userId);
  }, [userId]);

  // ask the backend to generate a plan
  const makePlan = async (id) => {
    setLoading(true);
    setError("");
    try {
      await axios.post(`${API}/${id}/plan`);
      await loadUser(id);
    } catch (err) {
      setError(err.response?.data?.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const res = await axios.post(API, form);
      localStorage.setItem("gymUserId", res.data._id);
      setUserId(res.data._id);
      makePlan(res.data._id);
    } catch (err) {
      setError(err.response?.data?.message || "Something went wrong");
    }
  };

  const startOver = () => {
    localStorage.removeItem("gymUserId");
    setUserId(null);
    setUser(null);
    setForm(emptyForm);
    setError("");
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white p-6">
      <div className="max-w-md mx-auto">
        <h1 className="text-3xl font-bold text-green-400 mb-4">Fit7</h1>
        <p className="text-gray-400 mb-4">Your AI-generated 7-day plan, built for your budget.</p>

        {/* 1. No user yet: show the form */}
        {!userId && (
          <form onSubmit={handleSubmit} className="space-y-3">
            {inputs.map(([name, label, type]) => (
              <input
                key={name}
                name={name}
                type={type}
                placeholder={label}
                value={form[name]}
                onChange={handleChange}
                required
                className={box}
              />
            ))}
            {selects.map(([name, label, options]) => (
              <div key={name}>
                <label className="text-sm text-gray-400">{label}</label>
                <select name={name} value={form[name]} onChange={handleChange} className={box}>
                  {options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            {error && <p className="text-red-400">{error}</p>}
            <button className="w-full p-2 rounded bg-green-500 text-black font-bold">Get my plan</button>
          </form>
        )}

        {/* 2. User exists: show dashboard */}
        {userId && !user && <p>Loading...</p>}

        {userId && user && (
          <div>
            <div className="flex justify-between items-center mb-4">
              <p className="text-lg">Hi {user.name}</p>
              <button onClick={startOver} className="text-sm text-gray-400 underline">
                New user
              </button>
            </div>

            {loading && <p className="text-yellow-400 mb-3">Generating your plan... (can take up to 30 seconds)</p>}
            {error && <p className="text-red-400 mb-3">{error}</p>}

            {user.plan ? (
              <PlanView plan={user.plan} targets={user.targets} />
            ) : (
              !loading && (
                <button onClick={() => makePlan(userId)} className="w-full p-2 rounded bg-green-500 text-black font-bold">
                  Generate my plan
                </button>
              )
            )}

            {user.plan && !loading && (
              <button onClick={() => makePlan(userId)} className="w-full p-2 mt-4 rounded border border-green-500 text-green-400">
                Generate a new plan (once every 7 days)
              </button>
            )}
          </div>
        )}

        <p className="text-xs text-gray-500 mt-8">
          AI-generated suggestions for beginners. Not medical advice. Check with a doctor before starting.
        </p>
      </div>
    </div>
  );
}