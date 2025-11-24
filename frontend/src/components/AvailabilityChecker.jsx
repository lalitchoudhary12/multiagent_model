// import React, { useState } from "react";
// import { checkAvailability } from "../api";

// export default function AvailabilityChecker() {
//   const [email, setEmail] = useState("");
//   const [date, setDate] = useState("");
//   const [result, setResult] = useState("");

//   const handleCheck = async () => {
//     try {
//       const res = await checkAvailability(email, date);
//       setResult(JSON.stringify(res.data, null, 2));
//     } catch (err) {
//       console.error(err);
//       setResult("Error checking availability");
//     }
//   };

//   return (
//     <section>
//       <h2>1. Check Availability</h2>
//       <label>Email</label>
//       <input value={email} onChange={(e) => setEmail(e.target.value)} />

//       <label>Date</label>
//       <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />

//       <button onClick={handleCheck}>Check</button>

//       {result && <pre className="result-box">{result}</pre>}
//     </section>
//   );
// }






import React, { useState } from "react";
import DatePicker from "react-datepicker";
import { checkAvailability, sendMail } from "../api";

export default function AvailabilityChecker({ userEmail, onSelectSlot, setProgress }) {
  const [attendeesText, setAttendeesText] = useState("");
  const [date, setDate] = useState(new Date());
  const [duration, setDuration] = useState(30);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [autoSending, setAutoSending] = useState(null); // index of slot being sent
  const [autoMsg, setAutoMsg] = useState("");

  const handleCheck = async () => {
    if (!userEmail) return alert("Authenticate first.");
    const attendees = attendeesText.split(',').map(s=>s.trim()).filter(Boolean);
    if (!attendees.length) return alert("Enter at least one attendee email (comma separated).");
    if (setProgress) setProgress(p=>({...p, inputs:true}));
    setLoading(true);
    setResult(null);
    try {
      const dateStr = date.toISOString().split("T")[0];
      const res = await checkAvailability(userEmail, attendees, dateStr, duration);
      setResult(res.data);
      if (setProgress) setProgress(p=>({...p, availability:true}));
    } catch (err) {
      console.error(err);
      setResult({ error: err?.response?.data || err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleAutoSend = async (slot, idx) => {
    if (!userEmail) return alert("Authenticate first.");
    const attendees = attendeesText.split(',').map(s=>s.trim()).filter(Boolean);
    if (!attendees.length) return alert("Enter attendee emails first.");
    setAutoSending(idx);
    setAutoMsg("");
    try {
      const s = new Date(slot.start);
      const e = new Date(slot.end);
      const dateStr = s.toLocaleDateString();
      const startStr = s.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
      const endStr = e.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
      const subject = `Meeting Confirmation ${dateStr}`;
      const body = `Proposal: ${dateStr} from ${startStr} to ${endStr} (${Math.round((e - s)/60000)} min). Please reply Confirm / Decline or propose alternative.`;
      const to = attendees.join(',');
      const r = await sendMail(userEmail, to, subject, body);
      setAutoMsg(`Mail sent (thread ${r.data.threadId || r.data.id}).`);
      if (setProgress) setProgress(p=>({...p, emailSent:true, slotChosen:true}));
      if (onSelectSlot) onSelectSlot(slot);
    } catch (err) {
      console.error(err);
      setAutoMsg(err?.response?.data || err.message);
    } finally {
      setAutoSending(null);
    }
  };

  const renderTable = () => {
    if (!result || result.error) return null;
    return (
      <table className="avail-table">
        <thead>
          <tr>
            <th>Attendee</th>
            <th>Busy Blocks</th>
            <th>Free Windows</th>
            <th>Busy %</th>
          </tr>
        </thead>
        <tbody>
          {result.attendees.map(a => (
            <tr key={a.email}>
              <td>{a.email}</td>
              <td>
                {a.busy.length ? a.busy.map((b,i)=>(
                  <div key={i} className="pill busy">{new Date(b.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} – {new Date(b.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</div>
                )) : <span className="muted">None</span>}
              </td>
              <td>
                {a.free.length ? a.free.map((f,i)=>(
                  <div key={i} className="pill free">{new Date(f.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} – {new Date(f.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</div>
                )) : <span className="muted">None</span>}
              </td>
              <td>{a.summary.busyPercent}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const renderCommon = () => {
    if (!result || result.error) return null;
    if (!result.common_free.length) return <div className="warn">No common slot ≥ {duration} min.</div>;
    return (
      <div className="slot-grid">
        {result.common_free.map((c,i)=>{
          const slotStart = new Date(c.start);
          const slotEnd = new Date(c.end);
          const totalMin = Math.round((slotEnd - slotStart)/60000);
          // build segments of chosen duration
          const segs = [];
          let cursor = new Date(slotStart.getTime());
          while (cursor.getTime() + duration*60000 <= slotEnd.getTime()+1) { // inclusive end
            const segEnd = new Date(cursor.getTime() + duration*60000);
            if (segEnd > slotEnd) break;
            segs.push({ start: new Date(cursor), end: segEnd });
            cursor = segEnd;
          }
          return (
            <div key={i} className="slot-card">
              <div className="slot-header">
                <div className="slot-main-line">🕒 #{i+1} {slotStart.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} – {slotEnd.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} <span className="len-pill">{totalMin}m</span></div>
                <div className="slot-sub-line">Segments of {duration}m: {segs.length || 1}</div>
              </div>
              <div className="segments">
                {segs.length ? segs.map((s,j)=> (
                  <button type="button" key={j} className="segment-pill" onClick={()=> onSelectSlot && onSelectSlot(s)}>↪ {new Date(s.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}-{new Date(s.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</button>
                )) : <div className="muted" style={{fontSize:'0.65rem'}}>Single segment equals chosen duration.</div>}
              </div>
              <div className="slot-actions">
                <button type="button" className="mini-btn" onClick={()=>{ onSelectSlot && onSelectSlot(c); if (setProgress) setProgress(p=>({...p, slotChosen:true})); }}>Select Slot</button>
                <button type="button" className="mini-btn" disabled={autoSending===i} onClick={()=>handleAutoSend(c,i)}>{autoSending===i? 'Sending...' : 'Send Mail'}</button>
              </div>
              {autoMsg && autoSending===null && <div className="auto-msg muted">{autoMsg}</div>}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section className="card">
      <h2>Multi-Person Availability</h2>
      <label>Attendees (comma separated)</label>
      <input value={attendeesText} onChange={e=>setAttendeesText(e.target.value)} placeholder="a@gmail.com, b@gmail.com" />
      <div className="row">
        <div className="col">
          <label>Date</label>
          <DatePicker selected={date} onChange={setDate} dateFormat="yyyy-MM-dd" />
        </div>
        <div style={{width:140}}>
          <label>Meeting Duration (min)</label>
          <input type="number" value={duration} onChange={e=>setDuration(parseInt(e.target.value)||30)} />
        </div>
      </div>
      <div style={{marginTop:12}}>
        <button onClick={handleCheck} disabled={loading}>{loading? 'Checking...' : 'Check Availability'}</button>
      </div>

      {result && result.error && <pre className="result-box">{String(result.error)}</pre>}
      {renderTable()}
      <h4 style={{marginTop:24, marginBottom:8}}>Common Free Slots</h4>
      {renderCommon()}
    </section>
  );
}
