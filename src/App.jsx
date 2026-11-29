import { useState, useMemo, useEffect, useCallback, useRef } from "react";
const GAS_URL = "https://script.google.com/macros/s/AKfycbzhWCQ0no9IE7MKoghuNloi7VSQoDBHeM185LidgqXiG6e5Q3aD9RlCltz6CUhPkIU/exec";

// Pure text/CSS wordmark — matches the RENÉE logo style (wide-spaced caps)
// without depending on any image file, so it can never show a broken-image icon.
function ReneeLogo({ size = 24, animated = false }) {
  const letters = ["R", "E", "N", "É", "E"];
  return (
    <span dir="ltr" style={{ display: "inline-flex", fontFamily: "Georgia, 'Times New Roman', serif", fontWeight: 400, color: COLORS.ink }}>
      {letters.map((ch, i) => (
        <span
          key={i}
          style={{
            fontSize: size,
            lineHeight: 1,
            marginLeft: i === 0 ? 0 : size * 0.38,
            display: "inline-block",
            ...(animated ? { opacity: 0, animation: `renee-letter 0.55s ease-out ${0.15 + i * 0.09}s forwards` } : {}),
          }}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}

const FUN_LOADING_MESSAGES = [
  "מוזגים כוס יין… 🍷",
  "סופרים את הטיפים…",
  "בודקים מי עבדה הכי קשה…",
  "מחשבים פנסיה…",
  "מסדרים את הבר…",
  "כמעט מוכן… ✨",
];
const TABS = [
  { key: "Staff", label: "צוות" },
  { key: "Shift", label: "משמרת" },
  { key: "Monthly", label: "חודשי" },
  { key: "Payment", label: "תשלומים" },
];
// Clean black & white palette — light page, black as the accent color (not dark mode)
const COLORS = {
  wine: "#161616",        // primary accent / waitresses — near-black
  wineDark: "#000000",
  wineTint: "#f1f1f1",    // light elevated surface
  gold: "#6b6b6b",        // secondary accent / bartenders — mid gray
  goldTint: "#f4f4f4",
  cream: "#fafafa",       // page background
  card: "#ffffff",
  ink: "#161616",          // primary text
  muted: "#8a8a8a",        // secondary text
  border: "#e4e4e4",
  success: "#2e8b3d",
  error: "#c0392b",
  errorBg: "#fbeceb",
};
const onWine = "#ffffff";  // text color to use on top of COLORS.wine (dark) fills
const onGold = "#ffffff";  // text color to use on top of COLORS.gold (dark) fills
function formatILS(n) { return "₪" + Number(n).toFixed(2); }
function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function parseDateStr(date) {
  if (!date) return "";
  // Date object — use local parts directly
  if (date instanceof Date) {
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
  }
  const s = String(date).trim();
  // Already clean YYYY-MM-DD with no time
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // ISO string with time e.g. "2026-05-31T21:00:00.000Z" — parse as Date and use LOCAL parts
  if (s.includes("T") || s.includes("Z")) {
    const d = new Date(s);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }
  // MM/DD/YYYY
  if (s.includes("/")) {
    const [m, d, y] = s.split("/");
    return `${y}-${m.padStart(2,"0")}-${d.padStart(2,"0")}`;
  }
  return s.slice(0, 10);
}
function getMonthKey(d) { return d.slice(0, 7); }
async function gasGet(action) {
  const res = await fetch(`${GAS_URL}?action=${action}`);
  return res.json();
}
async function gasPost(body) {
  const res = await fetch(GAS_URL, { method: "POST", body: JSON.stringify(body) });
  let json;
  try {
    json = await res.json();
  } catch (e) {
    // The server didn't return valid JSON (e.g. an error page) — treat as a real failure
    // instead of letting it look like nothing happened.
    throw new Error("השרת החזיר תגובה לא תקינה");
  }
  if (json && json.success === false) {
    throw new Error(json.error || "השרת דיווח על כשלון");
  }
  return json;
}
// staff shape: { name, active }
function initStaff() { return { waitresses: [], bartenders: [] }; }
export default function App() {
  const [tab, setTab] = useState("Shift");
  const [staff, setStaff] = useState(initStaff());
  const [shifts, setShifts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [splashDone, setSplashDone] = useState(false);
  const [funMsgIndex, setFunMsgIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");
  const [newWaitress, setNewWaitress] = useState("");
  const [newBartender, setNewBartender] = useState("");
  // Shift state
  const [shiftDate, setShiftDate] = useState(getTodayStr());
  const [selectedWaitresses, setSelectedWaitresses] = useState([]);
  const [selectedBartenders, setSelectedBartenders] = useState([]);
  const [waitressHours, setWaitressHours] = useState({});
  const [bartenderHours, setBartenderHours] = useState({});
  const [waitressTips, setWaitressTips] = useState("");
  const [bartenderTips, setBartenderTips] = useState("");
  const [shiftResult, setShiftResult] = useState(null);
  const [shiftLoading, setShiftLoading] = useState(false);
  const [saveError, setSaveError] = useState(null); // { date, rows, message } — persists until retried
  const [staffError, setStaffError] = useState(null); // { message, retry } — persists until retried
  const [bartenderShare, setBartenderShare] = useState(5);
  const [wDropOpen, setWDropOpen] = useState(false);
  const [bDropOpen, setBDropOpen] = useState(false);
  // Monthly
  const [monthFilter, setMonthFilter] = useState(getTodayStr().slice(0, 7));
  // Payment
  const [paymentName, setPaymentName] = useState("");
  const [paymentFrom, setPaymentFrom] = useState("");
  const [paymentTo, setPaymentTo] = useState(getTodayStr());
  const showSync = (msg, ms = 3000) => { setSyncMsg(msg); setTimeout(() => setSyncMsg(""), ms); };
  const loadData = useCallback(async () => {
    setLoading(true);
    setSyncMsg("טוען מ-Google Sheets...");
    try {
      const [staffData, shiftData] = await Promise.all([gasGet("getStaff"), gasGet("getShifts")]);
      const waitresses = [], bartenders = [];
      if (Array.isArray(staffData)) {
        staffData.forEach((row, i) => {
          if (i === 0 && row[0] === "role") return;
          const active = row[2] !== "inactive";
          if (row[0] === "waitress") waitresses.push({ name: row[1], active });
          if (row[0] === "bartender") bartenders.push({ name: row[1], active });
        });
      }
      if (waitresses.length > 0 || bartenders.length > 0) setStaff({ waitresses, bartenders });
      if (Array.isArray(shiftData) && shiftData.length > 1) {
        const shiftMap = {};
        shiftData.slice(1).forEach(row => {
          let [rawDate, type, name, hours, tips, pension, tipPerHourBefore, tipPerHourAfter, totalPool, transferToBartenders, bartenderSharePct, savedAt, status] = row;
          if (status === "archived") return;
          const date = parseDateStr(rawDate);
          if (!shiftMap[date]) shiftMap[date] = { date, waitressResults: [], bartenderResults: [], pension: 0, waitressTips: 0, bartenderTips: 0, transferToBartenders: 0, waitressPool: 0, bartenderPool: 0, bartenderSharePct: Number(bartenderSharePct) || 5 };
          if (type === "waitress") {
            shiftMap[date].waitressResults.push({ name, hrs: Number(hours), tips: Number(tips), pension: Number(pension), tipPerHourBefore: Number(tipPerHourBefore), tipPerHourAfter: Number(tipPerHourAfter) });
            shiftMap[date].transferToBartenders = Number(transferToBartenders);
            shiftMap[date].waitressTips = Number(totalPool);
          }
          if (type === "bartender") {
            shiftMap[date].bartenderResults.push({ name, hrs: Number(hours), tips: Number(tips), tipPerHour: Number(tipPerHourAfter) });
            shiftMap[date].bartenderTips = Number(totalPool);
          }
        });
        Object.values(shiftMap).forEach(s => {
          s.pension = s.waitressResults.reduce((a, w) => a + w.pension, 0);
          s.waitressPool = s.waitressResults.reduce((a, w) => a + w.tips, 0);
          s.bartenderPool = s.bartenderResults.reduce((a, b) => a + b.tips, 0);
        });
        setShifts(Object.values(shiftMap));
      }
      showSync("✅ סונכרן");
    } catch (e) {
      showSync("⚠️ לא ניתן להתחבר ל-Google Sheets");
    }
    setLoading(false);
  }, []);
  useEffect(() => { loadData(); }, [loadData]);
  // Keep the splash screen up for a minimum stretch so it doesn't flash by,
  // and cycle through a few playful status lines while it's showing.
  useEffect(() => {
    const t = setTimeout(() => setSplashDone(true), 2600);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (splashDone && !loading) return;
    const iv = setInterval(() => setFunMsgIndex(i => (i + 1) % FUN_LOADING_MESSAGES.length), 850);
    return () => clearInterval(iv);
  }, [splashDone, loading]);
  const staffSaving = useRef(false);
  async function saveStaffToSheets(newStaffObj) {
    if (staffSaving.current) return;
    staffSaving.current = true;
    try {
      const rows = [
        ...newStaffObj.waitresses.map(s => ["waitress", s.name, s.active ? "active" : "inactive"]),
        ...newStaffObj.bartenders.map(s => ["bartender", s.name, s.active ? "active" : "inactive"]),
      ];
      await gasPost({ action: "saveStaff", rows });
    } finally {
      staffSaving.current = false;
    }
  }
  async function addStaffToSheets(role, name) {
    await gasPost({ action: "addStaffMember", role, name, status: "active" });
  }
  async function removeStaffFromSheets(role, name) {
    await gasPost({ action: "removeStaffMember", role, name });
  }
  async function updateStaffStatusInSheets(role, name, active) {
    await gasPost({ action: "updateStaffStatus", role, name, status: active ? "active" : "inactive" });
  }
  async function addStaff(role) {
    const name = role === "waitress" ? newWaitress.trim() : newBartender.trim();
    if (!name) return;
    role === "waitress" ? setNewWaitress("") : setNewBartender("");
    await performAddStaff(role, name);
  }
  async function performAddStaff(role, name) {
    const key = role === "waitress" ? "waitresses" : "bartenders";
    const prevStaff = staff;
    const newStaff = { ...staff, [key]: [...staff[key], { name, active: true }] };
    setStaff(newStaff);
    setSaving(true);
    try {
      await addStaffToSheets(role, name);
      setStaffError(null);
      showSync("✅ איש הצוות נשמר");
    } catch (e) {
      // Don't let this look like a quiet success — the person shown on screen
      // was never actually written to the sheet, so undo the optimistic add.
      setStaff(prevStaff);
      setStaffError({ message: e.message || "שגיאה לא ידועה", retry: () => performAddStaff(role, name) });
    }
    setSaving(false);
  }
  async function removeStaff(role, name) {
    const key = role === "waitress" ? "waitresses" : "bartenders";
    const prevStaff = staff;
    const newStaff = { ...staff, [key]: staff[key].filter(s => s.name !== name) };
    setStaff(newStaff);
    try {
      await removeStaffFromSheets(role, name);
      setStaffError(null);
      showSync("✅ הוסר");
    } catch (e) {
      // The removal in the sheet failed — put the person back so the screen
      // doesn't claim they're gone when they're still in the database.
      setStaff(prevStaff);
      setStaffError({ message: e.message || "שגיאה לא ידועה", retry: () => removeStaff(role, name) });
    }
  }
  async function toggleActive(role, name) {
    const key = role === "waitress" ? "waitresses" : "bartenders";
    const person = staff[key].find(s => s.name === name);
    const newActive = !person.active;
    const prevStaff = staff;
    const newStaff = {
      ...staff,
      [key]: staff[key].map(s => s.name === name ? { ...s, active: newActive } : s)
    };
    setStaff(newStaff);
    try {
      await updateStaffStatusInSheets(role, name, newActive);
      setStaffError(null);
    } catch (e) {
      setStaff(prevStaff);
      setStaffError({ message: e.message || "שגיאה לא ידועה", retry: () => toggleActive(role, name) });
    }
  }
  const activeWaitresses = staff.waitresses.filter(s => s.active).map(s => s.name);
  const activeBartenders = staff.bartenders.filter(s => s.active).map(s => s.name);
  function handleDateChange(newDate) {
    setShiftDate(newDate);
    setShiftLoading(true);
    setShiftResult(null);
    setSaveError(null);
    setSelectedWaitresses([]);
    setSelectedBartenders([]);
    setWaitressHours({});
    setBartenderHours({});
    setWaitressTips("");
    setBartenderTips("");
    setBartenderShare(5);
    // Small delay so state clears visually before loading
    setTimeout(() => {
      setShifts(prev => {
        const existing = prev.find(s => s.date === newDate);
        if (existing) {
          const wNames = existing.waitressResults.map(w => w.name);
          const bNames = existing.bartenderResults.map(b => b.name);
          setSelectedWaitresses(wNames);
          setSelectedBartenders(bNames);
          const wHrs = {};
          existing.waitressResults.forEach(w => { wHrs[w.name] = String(w.hrs); });
          setWaitressHours(wHrs);
          const bHrs = {};
          existing.bartenderResults.forEach(b => { bHrs[b.name] = String(b.hrs); });
          setBartenderHours(bHrs);
          setWaitressTips(String(existing.waitressTips));
          setBartenderTips(String(existing.bartenderTips));
          setBartenderShare(existing.bartenderSharePct || 5);
          setShiftResult(existing);
        }
        setShiftLoading(false);
        return prev;
      });
    }, 300);
  }
  function toggleSelect(name, list, setList) {
    setList(l => l.includes(name) ? l.filter(n => n !== name) : [...l, name]);
  }
  async function calculateShift() {
    // Check if shift already exists
    const existing = shifts.find(s => s.date === shiftDate);
    if (existing) {
      const confirm = window.confirm(`כבר קיימת משמרת לתאריך ${shiftDate}.\n\nלחצ/י אישור כדי להחליף אותה, או ביטול כדי להשאיר את הנתונים הקיימים.`);
      if (!confirm) return;
    }
    const wTips = parseFloat(waitressTips) || 0;
    const bTips = parseFloat(bartenderTips) || 0;
    const sharePct = bartenderShare / 100;
    const transferToBartenders = wTips * sharePct;
    const afterTransfer = wTips - transferToBartenders;
    const pension = afterTransfer * 0.15;
    const waitressPool = afterTransfer * 0.85;
    const bartenderPool = bTips + transferToBartenders;
    const afterPension = afterTransfer;
    const totalWHours = selectedWaitresses.reduce((s, n) => s + (parseFloat(waitressHours[n]) || 0), 0);
    const totalBHours = selectedBartenders.reduce((s, n) => s + (parseFloat(bartenderHours[n]) || 0), 0);
    const waitressResults = selectedWaitresses.map(name => {
      const hrs = parseFloat(waitressHours[name]) || 0;
      const share = totalWHours > 0 ? (hrs / totalWHours) * waitressPool : 0;
      const shareBeforePension = totalWHours > 0 ? (hrs / totalWHours) * afterTransfer : 0;
      const myPension = totalWHours > 0 ? (hrs / totalWHours) * pension : 0;
      return { name, hrs, tips: share, pension: myPension, tipPerHourAfter: hrs > 0 ? share / hrs : 0, tipPerHourBefore: hrs > 0 ? shareBeforePension / hrs : 0 };
    });
    const bartenderResults = selectedBartenders.map(name => {
      const hrs = parseFloat(bartenderHours[name]) || 0;
      const share = totalBHours > 0 ? (hrs / totalBHours) * bartenderPool : 0;
      return { name, hrs, tips: share, tipPerHour: hrs > 0 ? share / hrs : 0 };
    });
    const result = { date: shiftDate, waitressResults, bartenderResults, pension, waitressTips: wTips, bartenderTips: bTips, transferToBartenders, waitressPool, bartenderPool, bartenderSharePct: bartenderShare };
    setShiftResult(result);
    setShifts(prev => [...prev.filter(s => s.date !== shiftDate), result]);
    const rows = [
      ...waitressResults.map(w => [shiftDate, "waitress", w.name, w.hrs, w.tips, w.pension, w.tipPerHourBefore, w.tipPerHourAfter, wTips, transferToBartenders, bartenderShare]),
      ...bartenderResults.map(b => [shiftDate, "bartender", b.name, b.hrs, b.tips, 0, 0, b.tipPerHour, bTips, 0, bartenderShare]),
    ];
    await saveShiftToSheets(shiftDate, rows);
  }
  async function saveShiftToSheets(date, rows) {
    setSaveError(null);
    setSaving(true);
    showSync("שומר...");
    try {
      await gasPost({ action: "archiveShift", date });
      await gasPost({ action: "saveShift", rows });
      showSync("✅ המשמרת נשמרה");
    } catch (e) {
      // Don't let this look like a quiet success — nothing was actually written to the
      // sheet, and the result on screen only lives in memory until it's retried.
      setSaveError({ date, rows, message: e.message || "שגיאה לא ידועה" });
    }
    setSaving(false);
  }
  function copyShiftSummary() {
    if (!shiftResult) return;
    let text = `סיכום משמרת — ${shiftResult.date}\n\n👩 מלצריות:\n`;
    shiftResult.waitressResults.forEach(w => { text += `- ${w.name}: ${formatILS(w.tips)} (${w.hrs} שעות) | לשעה לפני פנסיה: ${formatILS(w.tipPerHourBefore)} | אחרי: ${formatILS(w.tipPerHourAfter)}\n`; });
    text += `\n🍷 ברמנים:\n`;
    shiftResult.bartenderResults.forEach(b => { text += `- ${b.name}: ${formatILS(b.tips)} (${b.hrs} שעות) | לשעה: ${formatILS(b.tipPerHour)}\n`; });
    text += `\n💰 פנסיה שנגבתה: ${formatILS(shiftResult.pension)}`;
    navigator.clipboard.writeText(text).then(() => alert("הועתק!"));
  }
  const monthlyData = useMemo(() => {
    const filtered = shifts.filter(s => getMonthKey(s.date) === monthFilter);
    const wMap = {}, bMap = {};
    filtered.forEach(shift => {
      shift.waitressResults.forEach(w => {
        if (!wMap[w.name]) wMap[w.name] = { days: 0, hours: 0, pension: 0, tips: 0, tipPerHourBeforeSum: 0, tipPerHourAfterSum: 0 };
        wMap[w.name].days++; wMap[w.name].hours += w.hrs; wMap[w.name].pension += w.pension;
        wMap[w.name].tips += w.tips; wMap[w.name].tipPerHourBeforeSum += w.tipPerHourBefore; wMap[w.name].tipPerHourAfterSum += w.tipPerHourAfter;
      });
      shift.bartenderResults.forEach(b => {
        if (!bMap[b.name]) bMap[b.name] = { days: 0, hours: 0, tips: 0, tipPerHourSum: 0 };
        bMap[b.name].days++; bMap[b.name].hours += b.hrs; bMap[b.name].tips += b.tips; bMap[b.name].tipPerHourSum += b.tipPerHour;
      });
    });
    return { waitresses: wMap, bartenders: bMap };
  }, [shifts, monthFilter]);
  const paymentData = useMemo(() => {
    if (!paymentName) return null;
    const isWaitress = staff.waitresses.some(s => s.name === paymentName);
    const rows = shifts
      .filter(s => (!paymentFrom || s.date >= paymentFrom) && s.date <= paymentTo)
      .map(shift => {
        const w = shift.waitressResults?.find(x => x.name === paymentName);
        const b = shift.bartenderResults?.find(x => x.name === paymentName);
        const p = w || b;
        if (!p) return null;
        return { date: shift.date, hrs: p.hrs, tipPerHourBefore: isWaitress ? p.tipPerHourBefore : null, tipPerHourAfter: isWaitress ? p.tipPerHourAfter : p.tipPerHour, total: p.tips, totalBeforePension: isWaitress ? p.tips + p.pension : null };
      })
      .filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
    return { rows, grandTotal: rows.reduce((s, r) => s + r.total, 0), isWaitress };
  }, [paymentName, paymentFrom, paymentTo, shifts, staff]);
  if (loading || !splashDone) return (
    <div dir="rtl" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "system-ui, sans-serif", color: COLORS.ink, background: COLORS.cream }}>
      <style>{`
        @keyframes renee-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes renee-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
        @keyframes renee-dot { 0%, 80%, 100% { opacity: 0.2; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
        @keyframes renee-letter { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes renee-fade { 0% { opacity: 0; transform: translateY(4px); } 10% { opacity: 1; transform: translateY(0); } 90% { opacity: 1; } 100% { opacity: 0; transform: translateY(-4px); } }
        @keyframes renee-glass { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-8deg); } 75% { transform: rotate(8deg); } }
      `}</style>
      <ReneeLogo size={40} animated />
      <div style={{ fontSize: 13, color: COLORS.muted, letterSpacing: 2, marginTop: 16, animation: "renee-breathe 2s ease-in-out infinite" }}>ניהול טיפים</div>
      <div style={{ fontSize: 22, marginTop: 18, animation: "renee-glass 1.6s ease-in-out infinite" }}>🍷</div>
      <div style={{ display: "flex", gap: 6, marginTop: 16 }}>
        {[0, 1, 2].map(i => (
          <div key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: COLORS.ink, animation: `renee-dot 1.2s ease-in-out ${i * 0.15}s infinite` }} />
        ))}
      </div>
      <div key={funMsgIndex} style={{ fontSize: 12, color: COLORS.muted, marginTop: 18, minHeight: 16, animation: "renee-fade 0.85s ease-in-out" }}>
        {FUN_LOADING_MESSAGES[funMsgIndex]}
      </div>
    </div>
  );
  return (
    <div dir="rtl" style={{ fontFamily: "system-ui, sans-serif", maxWidth: 600, margin: "0 auto", padding: 16, background: COLORS.cream, minHeight: "100vh" }}>
      <div style={{ textAlign: "center", marginBottom: 2 }}>
        <ReneeLogo size={22} />
      </div>
      <div style={{ textAlign: "center", fontSize: 12, color: COLORS.muted, marginBottom: 2, letterSpacing: 1, marginTop: 4 }}>ניהול טיפים</div>
      <div style={{ textAlign: "center", fontSize: 11, color: "#c4c4c4", marginBottom: 12, letterSpacing: 1 }}>v3.2</div>
      {syncMsg && (
        <div style={{ textAlign: "center", fontSize: 12, color: syncMsg.includes("⚠️") ? COLORS.error : COLORS.success, marginBottom: 8, padding: "6px 12px", background: COLORS.card, borderRadius: 8, border: `1px solid ${COLORS.border}` }}>
          {syncMsg}
        </div>
      )}
      {/* Tabs */}
      <div style={{ display: "flex", gap: 6, marginBottom: 20, background: COLORS.card, borderRadius: 12, padding: 4, boxShadow: "0 1px 4px #0001", border: `1px solid ${COLORS.border}` }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            flex: 1, padding: "10px 0", border: "none", borderRadius: 10, cursor: "pointer",
            background: tab === t.key ? COLORS.wine : "transparent",
            color: tab === t.key ? onWine : COLORS.muted, fontWeight: tab === t.key ? 700 : 400, fontSize: 13,
          }}>{t.label}</button>
        ))}
      </div>
      {/* ===== STAFF TAB ===== */}
      {tab === "Staff" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {staffError && (
            <Card title="⚠️ שגיאת שמירה">
              <div style={{ color: COLORS.error, marginBottom: 8 }}>{staffError.message} — השינוי לא נשמר בגוגל שיטס עד שתנסו שוב.</div>
              <Btn onClick={staffError.retry} full disabled={saving}>
                {saving ? "מנסה שוב..." : "🔄 נסה שוב לשמור"}
              </Btn>
            </Card>
          )}
          {[{ role: "waitress", key: "waitresses", label: "👩 מלצריות", color: COLORS.wine, bg: COLORS.wineTint, newVal: newWaitress, setNew: setNewWaitress, placeholder: "הוספת שם מלצרית..." },
            { role: "bartender", key: "bartenders", label: "🍷 ברמנים", color: COLORS.gold, bg: COLORS.goldTint, newVal: newBartender, setNew: setNewBartender, placeholder: "הוספת שם ברמן/ית..." }
          ].map(({ role, key, label, color, bg, newVal, setNew, placeholder }) => (
            <Card key={role} title={label}>
              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <input value={newVal} onChange={e => setNew(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && addStaff(role)}
                  placeholder={placeholder} style={inputStyle} />
                <Btn onClick={() => addStaff(role)} primary disabled={saving}>הוספה</Btn>
              </div>
              {staff[key].length === 0 && <div style={{ color: COLORS.muted, fontSize: 13 }}>עדיין לא נוספו אנשי צוות</div>}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {staff[key].map(({ name, active }) => (
                  <div key={name} style={{ display: "flex", alignItems: "center", gap: 10, background: active ? bg : "#f2f2f2", borderRadius: 8, padding: "10px 14px", opacity: active ? 1 : 0.6 }}>
                    <span style={{ flex: 1, fontWeight: 600, fontSize: 14, color: active ? COLORS.ink : "#999" }}>{name}</span>
                    {/* Active toggle */}
                    <div onClick={() => toggleActive(role, name)} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                      <div style={{
                        width: 38, height: 20, borderRadius: 10, position: "relative",
                        background: active ? color : "#d0d0d0", transition: "background 0.2s",
                      }}>
                        <div style={{
                          position: "absolute", top: 2, right: active ? 20 : 2,
                          width: 16, height: 16, borderRadius: "50%", background: "#fff",
                          transition: "right 0.2s", boxShadow: "0 1px 3px #0003"
                        }} />
                      </div>
                      <span style={{ fontSize: 11, color: active ? color : "#aaa", fontWeight: 600, width: 44 }}>{active ? "פעיל/ה" : "לא פעיל/ה"}</span>
                    </div>
                    <button onClick={() => removeStaff(role, name)} style={{ background: "none", border: "none", cursor: "pointer", color: COLORS.error, fontSize: 18, lineHeight: 1, padding: "0 2px" }}>×</button>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
      {/* ===== SHIFT TAB ===== */}
      {tab === "Shift" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Card title="📅 הגדרת משמרת">
            <label style={labelStyle}>תאריך</label>
            <input type="date" value={shiftDate} onChange={e => handleDateChange(e.target.value)} style={{ ...inputStyle, marginBottom: 12 }} />
            {shiftLoading && (
              <div style={{ textAlign: "center", padding: "16px 0", color: COLORS.wine, fontSize: 13, fontWeight: 600 }}>
                ⏳ טוען נתוני משמרת...
              </div>
            )}
            {!shiftLoading && (
            <div>
            <ShiftDropdown
              label="👩 מלצריות"
              color={COLORS.wine}
              activeBg={COLORS.wineTint}
              open={wDropOpen}
              onToggle={() => setWDropOpen(o => !o)}
              activeStaff={activeWaitresses}
              selected={selectedWaitresses}
              hours={waitressHours}
              onSelect={name => toggleSelect(name, selectedWaitresses, setSelectedWaitresses)}
              onHoursChange={(name, val) => setWaitressHours(h => ({ ...h, [name]: val }))}
            />
            {/* Bartenders dropdown */}
            <ShiftDropdown
              label="🍷 ברמנים"
              color={COLORS.gold}
              activeBg={COLORS.goldTint}
              open={bDropOpen}
              onToggle={() => setBDropOpen(o => !o)}
              activeStaff={activeBartenders}
              selected={selectedBartenders}
              hours={bartenderHours}
              onSelect={name => toggleSelect(name, selectedBartenders, setSelectedBartenders)}
              onHoursChange={(name, val) => setBartenderHours(h => ({ ...h, [name]: val }))}
            />
            <div style={{ display: "flex", gap: 8, marginBottom: 8, marginTop: 4 }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>טיפים מלצריות (₪)</label>
                <input type="number" value={waitressTips} onChange={e => setWaitressTips(e.target.value)} style={inputStyle} placeholder="0" />
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>טיפים ברמנים (₪)</label>
                <input type="number" value={bartenderTips} onChange={e => setBartenderTips(e.target.value)} style={inputStyle} placeholder="0" />
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={labelStyle}>אחוז מטיפי המלצריות שעובר לברמנים</label>
              <div style={{ display: "flex", gap: 8 }}>
                {[5, 10].map(pct => (
                  <div key={pct} onClick={() => setBartenderShare(pct)} style={{
                    flex: 1, textAlign: "center", padding: "10px 0", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: 14,
                    background: bartenderShare === pct ? COLORS.gold : "#f2f2f2",
                    color: bartenderShare === pct ? onGold : COLORS.muted,
                    border: `2px solid ${bartenderShare === pct ? COLORS.gold : "transparent"}`,
                    transition: "all 0.15s",
                  }}>{pct}%</div>
                ))}
              </div>
            </div>
            {saveError && (
              <div style={{ background: COLORS.errorBg, border: `1.5px solid ${COLORS.error}`, borderRadius: 8, padding: 10, marginBottom: 10, fontSize: 13 }}>
                <div style={{ color: COLORS.error, fontWeight: 700, marginBottom: 4 }}>⚠️ לא נשמר ב-Google Sheets</div>
                <div style={{ color: COLORS.error, marginBottom: 8 }}>{saveError.message} — המספרים שלמעלה נמצאים רק על המסך הזה עד שהשמירה תצליח.</div>
                <Btn onClick={() => saveShiftToSheets(saveError.date, saveError.rows)} full disabled={saving}>
                  {saving ? "מנסה שוב..." : "🔄 נסה שוב לשמור"}
                </Btn>
              </div>
            )}
            <Btn onClick={calculateShift} full primary disabled={saving}>
              {saving ? "שומר..." : "חשב ושמור משמרת"}
            </Btn>
            </div>
            )}
          </Card>
          {shiftResult && (
            <Card title={`📊 תוצאות — ${shiftResult.date}`}>
              <div style={{ background: COLORS.wineTint, borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 13 }}>
                <div>סה״כ טיפי מלצריות: {formatILS(shiftResult.waitressTips)}</div>
                <div>פנסיה (15%): <strong style={{ color: COLORS.error }}>{formatILS(shiftResult.pension)}</strong></div>
                <div>העברה לברמנים ({shiftResult.bartenderSharePct || 5}%): {formatILS(shiftResult.transferToBartenders)}</div>
                <div>מאגר מלצריות: {formatILS(shiftResult.waitressPool)} &nbsp;|&nbsp; מאגר ברמנים: {formatILS(shiftResult.bartenderPool)}</div>
              </div>
              <div style={{ fontWeight: 700, marginBottom: 6, color: COLORS.wine }}>👩 מלצריות</div>
              {shiftResult.waitressResults.map(w => (
                <div key={w.name} style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 13 }}>
                  <div style={{ fontWeight: 600 }}>{w.name} — {w.hrs} שעות</div>
                  <div>טיפים: <strong>{formatILS(w.tips)}</strong> &nbsp;|&nbsp; עם פנסיה: <strong>{formatILS(w.tips + w.pension)}</strong> &nbsp;|&nbsp; פנסיה: <strong style={{ color: COLORS.error }}>{formatILS(w.pension)}</strong></div>
                  <div style={{ color: COLORS.muted }}>לשעה לפני פנסיה: {formatILS(w.tipPerHourBefore)} &nbsp;|&nbsp; אחרי: {formatILS(w.tipPerHourAfter)}</div>
                </div>
              ))}
              <div style={{ fontWeight: 700, marginBottom: 6, color: COLORS.gold, marginTop: 8 }}>🍷 ברמנים</div>
              {shiftResult.bartenderResults.map(b => (
                <div key={b.name} style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 13 }}>
                  <div style={{ fontWeight: 600 }}>{b.name} — {b.hrs} שעות</div>
                  <div>טיפים: <strong>{formatILS(b.tips)}</strong></div>
                  <div style={{ color: COLORS.muted }}>לשעה: {formatILS(b.tipPerHour)}</div>
                </div>
              ))}
              <Btn onClick={copyShiftSummary} full>📋 העתקת סיכום משמרת</Btn>
            </Card>
          )}
        </div>
      )}
      {/* ===== MONTHLY TAB ===== */}
      {tab === "Monthly" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Card title="📆 סיכום חודשי">
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 16 }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>חודש</label>
                <input type="month" value={monthFilter} onChange={e => setMonthFilter(e.target.value)} style={inputStyle} />
              </div>
              <Btn onClick={loadData}>🔄</Btn>
            </div>
            <div style={{ fontWeight: 700, color: COLORS.wine, marginBottom: 8 }}>👩 מלצריות</div>
            {Object.keys(monthlyData.waitresses).length === 0 && <div style={{ color: COLORS.muted, fontSize: 13, marginBottom: 12 }}>אין נתונים לחודש זה</div>}
            {Object.entries(monthlyData.waitresses).map(([name, d]) => (
              <div key={name} style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 13 }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{name}</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
                  <span style={{ color: COLORS.muted }}>ימי עבודה:</span><span>{d.days}</span>
                  <span style={{ color: COLORS.muted }}>סה״כ שעות:</span><span>{d.hours}</span>
                  <span style={{ color: COLORS.muted }}>ממוצע לשעה לפני פנסיה:</span><span>{formatILS(d.days > 0 ? d.tipPerHourBeforeSum / d.days : 0)}</span>
                  <span style={{ color: COLORS.muted }}>ממוצע לשעה אחרי פנסיה:</span><span>{formatILS(d.days > 0 ? d.tipPerHourAfterSum / d.days : 0)}</span>
                  <span style={{ color: COLORS.muted }}>סה״כ פנסיה:</span><span style={{ color: COLORS.error }}>{formatILS(d.pension)}</span>
                  <span style={{ color: COLORS.muted }}>סה״כ טיפים אחרי פנסיה:</span><span style={{ fontWeight: 700 }}>{formatILS(d.tips)}</span>
                  <span style={{ color: COLORS.muted }}>סה״כ טיפים כולל פנסיה:</span><span style={{ fontWeight: 700 }}>{formatILS(d.tips + d.pension)}</span>
                </div>
              </div>
            ))}
            <div style={{ fontWeight: 700, color: COLORS.gold, marginBottom: 8, marginTop: 12 }}>🍷 ברמנים</div>
            {Object.keys(monthlyData.bartenders).length === 0 && <div style={{ color: COLORS.muted, fontSize: 13, marginBottom: 12 }}>אין נתונים לחודש זה</div>}
            {Object.entries(monthlyData.bartenders).map(([name, d]) => (
              <div key={name} style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 13 }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{name}</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
                  <span style={{ color: COLORS.muted }}>ימי עבודה:</span><span>{d.days}</span>
                  <span style={{ color: COLORS.muted }}>סה״כ שעות:</span><span>{d.hours}</span>
                  <span style={{ color: COLORS.muted }}>ממוצע לשעה:</span><span>{formatILS(d.days > 0 ? d.tipPerHourSum / d.days : 0)}</span>
                  <span style={{ color: COLORS.muted }}>סה״כ טיפים:</span><span style={{ fontWeight: 700 }}>{formatILS(d.tips)}</span>
                </div>
              </div>
            ))}
            <Btn onClick={() => {
              let text = `סיכום חודשי — ${monthFilter}\n\nמלצריות:\nשם | ימים | שעות | ממוצע לפני | ממוצע אחרי | פנסיה | סה״כ\n`;
              Object.entries(monthlyData.waitresses).forEach(([name, d]) => {
                text += `${name} | ${d.days} | ${d.hours} | ${formatILS(d.days > 0 ? d.tipPerHourBeforeSum / d.days : 0)} | ${formatILS(d.days > 0 ? d.tipPerHourAfterSum / d.days : 0)} | ${formatILS(d.pension)} | ${formatILS(d.tips)}\n`;
              });
              text += `\nברמנים:\nשם | ימים | שעות | ממוצע לשעה | סה״כ\n`;
              Object.entries(monthlyData.bartenders).forEach(([name, d]) => {
                text += `${name} | ${d.days} | ${d.hours} | ${formatILS(d.days > 0 ? d.tipPerHourSum / d.days : 0)} | ${formatILS(d.tips)}\n`;
              });
              navigator.clipboard.writeText(text).then(() => alert("הועתק!"));
            }} full>📋 העתקת סיכום חודשי</Btn>
          </Card>
        </div>
      )}
      {/* ===== PAYMENT TAB ===== */}
      {tab === "Payment" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Card title="💸 בדיקת תשלום">
            <label style={labelStyle}>בחירת איש/אשת צוות</label>
            <select value={paymentName} onChange={e => setPaymentName(e.target.value)} style={{ ...inputStyle, marginBottom: 12 }}>
              <option value="">-- בחירה --</option>
              <optgroup label="מלצריות">{staff.waitresses.map(s => <option key={s.name} value={s.name}>{s.name}{!s.active ? " (לא פעיל/ה)" : ""}</option>)}</optgroup>
              <optgroup label="ברמנים">{staff.bartenders.map(s => <option key={s.name} value={s.name}>{s.name}{!s.active ? " (לא פעיל/ה)" : ""}</option>)}</optgroup>
            </select>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>מתאריך</label>
                <input type="date" value={paymentFrom} onChange={e => setPaymentFrom(e.target.value)} style={inputStyle} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>עד תאריך</label>
                <input type="date" value={paymentTo} onChange={e => setPaymentTo(e.target.value)} style={inputStyle} />
              </div>
            </div>
            {paymentData && paymentData.rows.length === 0 && (
              <div style={{ color: COLORS.muted, fontSize: 13, textAlign: "center", padding: 20 }}>לא נמצאו משמרות בטווח הזה</div>
            )}
            {paymentData && paymentData.rows.length > 0 && (
              <>
                {paymentData.rows.map(r => (
                  <div key={r.date} style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 13 }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>📅 {r.date}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
                      <span style={{ color: COLORS.muted }}>שעות:</span><span>{r.hrs}</span>
                      {paymentData.isWaitress && <><span style={{ color: COLORS.muted }}>לשעה לפני פנסיה:</span><span>{formatILS(r.tipPerHourBefore)}</span></>}
                      <span style={{ color: COLORS.muted }}>לשעה אחרי פנסיה:</span><span>{formatILS(r.tipPerHourAfter)}</span>
                      {paymentData.isWaitress && <><span style={{ color: COLORS.muted }}>סה״כ לפני פנסיה:</span><span>{formatILS(r.totalBeforePension)}</span></>}
                      <span style={{ color: COLORS.muted }}>סה״כ:</span><span style={{ fontWeight: 700 }}>{formatILS(r.total)}</span>
                    </div>
                  </div>
                ))}
                <div style={{ background: COLORS.wine, color: onWine, borderRadius: 10, padding: "12px 16px", textAlign: "center", fontWeight: 700, fontSize: 16, marginTop: 4 }}>
                  סה״כ לתשלום ל{paymentName}: {formatILS(paymentData.grandTotal)}
                </div>
                <Btn full onClick={() => {
                  let text = `תשלום עבור ${paymentName}\n${paymentFrom || "הכל"} → ${paymentTo}\n\n`;
                  paymentData.rows.forEach(r => { text += `${r.date}: ${r.hrs} שעות | אחרי פנסיה: ${formatILS(r.tipPerHourAfter)}/שעה | סה״כ: ${formatILS(r.total)}\n`; });
                  text += `\nסה״כ לתשלום: ${formatILS(paymentData.grandTotal)}`;
                  navigator.clipboard.writeText(text).then(() => alert("הועתק!"));
                }}>📋 העתקת סיכום תשלום</Btn>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
function ShiftDropdown({ label, color, activeBg, open, onToggle, activeStaff, selected, hours, onSelect, onHoursChange }) {
  const selectedCount = selected.length;
  const missingHours = selected.filter(n => !hours[n] || hours[n] === "").length;
  return (
    <div style={{ marginBottom: 14 }}>
      {/* Dropdown trigger */}
      <div onClick={onToggle} style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        background: open ? activeBg : "#f8f8f8",
        border: `2px solid ${open ? color : COLORS.border}`,
        borderRadius: open ? "8px 8px 0 0" : 8,
        padding: "10px 14px", cursor: "pointer", transition: "all 0.15s",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontWeight: 600, fontSize: 13, color: open ? color : COLORS.ink }}>{label}</span>
          {selectedCount > 0 && (
            <span style={{ background: color, color: "#ffffff", borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700 }}>
              נבחרו {selectedCount}
            </span>
          )}
          {missingHours > 0 && (
            <span style={{ background: "#f3dca0", color: "#8a5a10", borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700 }}>
              חסרות שעות ל-{missingHours}
            </span>
          )}
        </div>
        <span style={{ color: COLORS.muted, fontSize: 16, transition: "transform 0.2s", display: "inline-block", transform: open ? "rotate(180deg)" : "rotate(0deg)" }}>▾</span>
      </div>
      {/* Dropdown content */}
      {open && (
        <div style={{ border: `2px solid ${color}`, borderTop: "none", borderRadius: "0 0 8px 8px", overflow: "hidden" }}>
          {activeStaff.length === 0 && (
            <div style={{ padding: "12px 14px", fontSize: 13, color: COLORS.muted }}>אין אנשי צוות פעילים. סמנו אותם כפעילים בלשונית צוות.</div>
          )}
          {activeStaff.map((name, i) => {
            const isSelected = selected.includes(name);
            return (
              <div key={name} style={{
                display: "flex", alignItems: "center", gap: 10,
                background: isSelected ? activeBg : COLORS.card,
                padding: "10px 14px",
                borderTop: i > 0 ? `1px solid ${COLORS.border}` : "none",
              }}>
                {/* Checkbox */}
                <div onClick={() => onSelect(name)} style={{
                  width: 20, height: 20, borderRadius: 4, flexShrink: 0, cursor: "pointer",
                  border: `2px solid ${isSelected ? color : "#ccc"}`,
                  background: isSelected ? color : COLORS.card,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  {isSelected && <span style={{ color: "#ffffff", fontSize: 13, fontWeight: 700, lineHeight: 1 }}>✓</span>}
                </div>
                {/* Name */}
                <span onClick={() => onSelect(name)} style={{ flex: 1, fontWeight: isSelected ? 600 : 400, fontSize: 14, cursor: "pointer" }}>{name}</span>
                {/* Hours input — always visible when selected */}
                {isSelected && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="number" min="0" step="0.5" placeholder="שעות"
                      value={hours[name] || ""}
                      onChange={e => onHoursChange(name, e.target.value)}
                      onClick={e => e.stopPropagation()}
                      style={{ width: 58, padding: "4px 8px", borderRadius: 6, border: `1.5px solid ${hours[name] ? color : "#dca94f"}`, fontSize: 13, outline: "none", textAlign: "center" }}
                    />
                    <span style={{ fontSize: 12, color: COLORS.muted }}>שעות</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
function Card({ title, children }) {
  return (
    <div style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 14, padding: 16, boxShadow: "0 1px 6px #0001" }}>
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12, color: COLORS.ink }}>{title}</div>
      {children}
    </div>
  );
}
function Btn({ onClick, children, full, primary, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      width: full ? "100%" : "auto", padding: "10px 16px", border: "none", borderRadius: 8,
      cursor: disabled ? "not-allowed" : "pointer",
      background: primary ? COLORS.wine : COLORS.wineTint,
      color: primary ? onWine : COLORS.wine,
      fontWeight: 600, fontSize: 14, marginTop: full ? 8 : 0, opacity: disabled ? 0.6 : 1,
    }}>{children}</button>
  );
}
const inputStyle = { width: "100%", padding: "8px 10px", borderRadius: 8, border: `1.5px solid ${COLORS.border}`, fontSize: 13, boxSizing: "border-box", outline: "none", background: "#ffffff", color: COLORS.ink };
const labelStyle = { fontSize: 12, color: COLORS.muted, display: "block", marginBottom: 4 };
