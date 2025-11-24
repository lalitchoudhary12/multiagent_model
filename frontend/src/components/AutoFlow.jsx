import React, { useState } from "react";
import DatePicker from "react-datepicker";
import {
  checkAvailability,
  sendMail,
  readLatestReply,
  interpretReply,
  createEvent
} from "../api";

export default function AutoFlow({ userEmail }) {
  const [attendeesText, setAttendeesText] = useState("");
  const [dateTime, setDateTime] = useState(new Date());
  const [toast, setToast] = useState("");
  const [running, setRunning] = useState(false);

  const showToast = (t) => {
    setToast(t);
    setTimeout(()=>setToast(""), 3500);
  };

  const runAuto = async () => {
    if (!userEmail) return alert("Please sign in and paste your email at top.");
    const attendees = attendeesText.split(",").map(s=>s.trim()).filter(Boolean);
    if (!attendees.length) return alert("Enter at least one attendee email.");

    setRunning(true);
    try {
      showToast("Checking availability...");
      const dateOnly = dateTime.toISOString().split("T")[0];
      await checkAvailability(userEmail, attendees, dateOnly);

      showToast("Sending confirmation mail...");
      const to = attendees[0]; // simple: send to first attendee (or you could email all)
      const whenStr = dateTime.toLocaleString();
      await sendMail(userEmail, to, "Meeting confirmation", `Can I schedule a meeting on ${whenStr}? Reply YES/NO.`);

      showToast("Waiting a few seconds for replies...");
      await new Promise((r)=>setTimeout(r, 30000));

      showToast("Reading latest reply...");
      const replyRes = await readLatestReply(userEmail);
      const body = replyRes.data.body || replyRes.data.snippet || "";

      showToast("Interpreting reply...");
      const intentRes = await interpretReply(body);
      console.log("Intent response:", intentRes); // Debug log
      
      let intent = "maybe";
      try {
        // Handle different response formats
        if (intentRes.data?.result?.intent) {
          intent = intentRes.data.result.intent;
        } else if (intentRes.data?.intent) {
          intent = intentRes.data.intent;
        } else if (typeof intentRes.data === "string") {
          const parsed = JSON.parse(intentRes.data);
          intent = parsed.intent || parsed.result?.intent || "maybe";
        } else if (intentRes.data?.result) {
          intent = intentRes.data.result.intent || intentRes.data.result || "maybe";
        }
        
        // Normalize intent to lowercase for comparison
        intent = intent.toString().toLowerCase().trim();
        console.log("Parsed intent:", intent); // Debug log
        
      } catch (error) {
        console.error("Error parsing intent:", error);
        intent = "maybe";
      }

      // Check for positive confirmation (more flexible matching)
      if (intent !== "yes" && !intent.includes("yes") && intent !== "confirm" && intent !== "confirmed") {
        showToast(`Attendee response: "${intent}". Not confirmed. Stopping.`);
        setRunning(false);
        return;
      }
      
      showToast(`Attendee confirmed: "${intent}". Proceeding with scheduling...`);

      showToast("Scheduling meeting...");
      const start = dateTime.toISOString();
      const end = new Date(dateTime.getTime()+30*60000).toISOString();
      const createRes = await createEvent(userEmail, attendees, "Auto Scheduled Meeting", start, end);
      console.log("createRes", createRes.data);
      showToast("Meeting scheduled!");
    } catch (err) {
      console.error(err);
      showToast("Auto flow failed. Check console.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="card">
      <h2>Auto Flow — One Click</h2>
      <label>Attendees (comma separated)</label>
      <input value={attendeesText} onChange={(e)=>setAttendeesText(e.target.value)} placeholder="a@gmail.com, b@gmail.com" />

      <label>Date & Time</label>
      <DatePicker selected={dateTime} onChange={(d)=>setDateTime(d)} showTimeSelect dateFormat="yyyy-MM-dd HH:mm" />

      <div style={{marginTop:12}}>
        <button onClick={runAuto} disabled={running}>{running ? "Running..." : "Start Auto Scheduling"}</button>
      </div>

      {toast && <div className="toast">{toast}</div>}
    </section>
  );
}
