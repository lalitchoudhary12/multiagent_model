// import React, { useState } from "react";
// import { createEvent } from "../api";

// export default function Scheduler() {
//   const [email, setEmail] = useState("");
//   const [start, setStart] = useState("");
//   const [end, setEnd] = useState("");
//   const [res, setRes] = useState("");

//   const handleSchedule = async () => {
//     const result = await createEvent(email, start, end);
//     setRes(JSON.stringify(result.data, null, 2));
//   };

//   return (
//     <section>
//       <h2>4. Create Meeting (Auto Schedule)</h2>

//       <label>Email</label>
//       <input value={email} onChange={(e) => setEmail(e.target.value)} />

//       <label>Start DateTime</label>
//       <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />

//       <label>End DateTime</label>
//       <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />

//       <button onClick={handleSchedule}>Schedule</button>

//       {res && <pre className="result-box">{res}</pre>}
//     </section>
//   );
// }








import React, { useState } from "react";
import { createEvent } from "../api";
import DatePicker from "react-datepicker";

export default function Scheduler({ userEmail, prefill }) {
  const [attendeesText, setAttendeesText] = useState("");
  const [summary, setSummary] = useState("Auto-scheduled meeting");
  const [start, setStart] = useState(new Date());
  const [end, setEnd] = useState(new Date(new Date().getTime() + 30*60000));
  const [res, setRes] = useState("");

  React.useEffect(()=>{
    if (prefill && prefill.start && prefill.end) {
      setStart(new Date(prefill.start));
      setEnd(new Date(prefill.end));
    }
  }, [prefill]);

  const formatEventResult = (data) => {
    if (typeof data === "string") return data;
    
    let formatted = `🎉 Meeting Created Successfully!\n\n`;
    
    if (data.summary) {
      formatted += `📝 Title: ${data.summary}\n`;
    }
    
    if (data.start && data.end) {
      const startTime = new Date(data.start.dateTime || data.start.date).toLocaleString();
      const endTime = new Date(data.end.dateTime || data.end.date).toLocaleString();
      formatted += `🕐 Time: ${startTime} - ${endTime}\n`;
    }
    
    if (data.attendees && data.attendees.length > 0) {
      formatted += `👥 Attendees:\n`;
      data.attendees.forEach((attendee, index) => {
        formatted += `   ${index + 1}. ${attendee.email}${attendee.responseStatus ? ` (${attendee.responseStatus})` : ''}\n`;
      });
    }
    
    if (data.hangoutLink) {
      formatted += `🔗 Google Meet: ${data.hangoutLink}\n`;
    }
    
    if (data.htmlLink) {
      formatted += `📅 Calendar Link: ${data.htmlLink}\n`;
    }
    
    if (data.location) {
      formatted += `📍 Location: ${data.location}\n`;
    }
    
    formatted += `\n✅ Event ID: ${data.id || 'Generated'}\n`;
    
    return formatted;
  };

  const handleCreate = async () => {
    if (!userEmail) return alert("Please paste your signed-in email in the top box.");
    const attendees = attendeesText.split(",").map(s=>s.trim()).filter(Boolean);
    if (!attendees.length) return alert("Add at least one attendee email (comma separated).");
    try {
      const r = await createEvent(userEmail, attendees, summary, start.toISOString(), end.toISOString());
      const formatted = formatEventResult(r.data);
      setRes(formatted);
    } catch (err) {
      console.error(err);
      setRes(err?.response?.data || err.message);
    }
  };

  return (
    <section className="card">
      <h2>Create Meeting (Calendar + Meet)</h2>
      <label>Attendees (comma separated)</label>
      <input value={attendeesText} onChange={(e) => setAttendeesText(e.target.value)} placeholder="a@gmail.com, b@gmail.com" />
      <label>Summary</label>
      <input value={summary} onChange={(e) => setSummary(e.target.value)} />
      <div className="row">
        <div className="col">
          <label>Start</label>
          <DatePicker selected={start} onChange={(d)=>setStart(d)} showTimeSelect dateFormat="yyyy-MM-dd HH:mm" />
        </div>
        <div style={{width:220}}>
          <label>End</label>
          <DatePicker selected={end} onChange={(d)=>setEnd(d)} showTimeSelect dateFormat="yyyy-MM-dd HH:mm" />
        </div>
      </div>
      <div style={{marginTop:12}}>
        <button onClick={handleCreate}>Create Event</button>
      </div>

      {res && <pre className="result-box">{res}</pre>}
    </section>
  );
}
