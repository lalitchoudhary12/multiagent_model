// import React, { useState } from "react";
// import { sendMail } from "../api";

// export default function MailSender() {
//   const [email, setEmail] = useState("");
//   const [time, setTime] = useState("");
//   const [res, setRes] = useState("");

//   const handleSend = async () => {
//     try {
//       const out = await sendMail(email, time);
//       setRes(JSON.stringify(out.data, null, 2));
//     } catch {
//       setRes("Error sending mail");
//     }
//   };

//   return (
//     <section>
//       <h2>2. Send Confirmation Mail</h2>

//       <label>Recipient Email</label>
//       <input value={email} onChange={(e) => setEmail(e.target.value)} />

//       <label>Meeting Time</label>
//       <input value={time} onChange={(e) => setTime(e.target.value)} />

//       <button onClick={handleSend}>Send Mail</button>

//       {res && <pre className="result-box">{res}</pre>}
//     </section>
//   );
// }





import React, { useState } from "react";
import { sendMail } from "../api";

export default function MailSender({ userEmail, prefillSlot, onSent }) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("Meeting request");
  const [body, setBody] = useState("Can I schedule a meeting with you on Friday at 10 AM?");
  const [res, setRes] = useState("");
  const [loading, setLoading] = useState(false);
  const [slotStart, setSlotStart] = useState(null);
  const [slotEnd, setSlotEnd] = useState(null);

  const formatMailResult = (data) => {
    if (typeof data === "string") return data;
    
    let formatted = `📧 Email Sent Successfully!\n\n`;
    
    if (data.id) {
      formatted += `📨 Message ID: ${data.id}\n`;
    }
    
    if (data.threadId) {
      formatted += `🧵 Thread ID: ${data.threadId}\n`;
    }
    
    formatted += `📤 From: ${userEmail}\n`;
    formatted += `📥 To: ${to}\n`;
    formatted += `📋 Subject: ${subject}\n`;
    formatted += `📝 Body Preview: ${body.substring(0, 100)}${body.length > 100 ? '...' : ''}\n`;
    
    if (data.labelIds && data.labelIds.length > 0) {
      formatted += `🏷️ Labels: ${data.labelIds.join(', ')}\n`;
    }
    
    formatted += `\n✅ Status: Delivered\n`;
    formatted += `⏰ Sent at: ${new Date().toLocaleString()}\n`;
    
    return formatted;
  };

  const handleSend = async () => {
    if (!userEmail) return alert("Please paste your signed-in email in the top box.");
    if (!to) return alert("Enter recipient email");
    setLoading(true);
    setRes("");
    try {
      const r = await sendMail(userEmail, to, subject, body);
      if (r.data.threadId) {
        localStorage.setItem('last_sent_thread', r.data.threadId);
      }
      const formatted = formatMailResult(r.data);
      setRes(formatted);
      if (onSent) onSent();
    } catch (err) {
      console.error(err);
      setRes(err?.response?.data || err.message);
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(()=>{
    if (prefillSlot) {
      const s = new Date(prefillSlot.start);
      const e = new Date(prefillSlot.end);
      setSlotStart(s);
      setSlotEnd(e);
      setBody(`Can we have the meeting on ${s.toLocaleDateString()} between ${s.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} and ${e.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}? Please confirm or propose another time.`);
    }
  }, [prefillSlot]);

  // Auto update body when user tweaks times within same slot
  React.useEffect(()=>{
    if (prefillSlot && slotStart && slotEnd) {
      setBody(`Proposal: ${slotStart.toLocaleDateString()} from ${slotStart.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} to ${slotEnd.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}. Please reply Confirm / Decline or suggest alternative within ${new Date(prefillSlot.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} - ${new Date(prefillSlot.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}.`);
    }
  }, [slotStart, slotEnd, prefillSlot]);

  const formatTimeInput = (dt) => dt ? dt.getHours().toString().padStart(2,'0') + ':' + dt.getMinutes().toString().padStart(2,'0') : '';
  const slotMin = prefillSlot ? formatTimeInput(new Date(prefillSlot.start)) : undefined;
  const slotMax = prefillSlot ? formatTimeInput(new Date(prefillSlot.end)) : undefined;

  return (
    <section className="card">
      <h2>Send Availability Confirmation Mail</h2>
      {prefillSlot && (
        <div className="muted" style={{marginBottom:8}}>
          Selected common slot: {new Date(prefillSlot.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} - {new Date(prefillSlot.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
        </div>
      )}
      {prefillSlot && (
        <div className="row">
          <div className="col">
            <label>Slot Start (within selected)</label>
            <input type="time" step="300" min={slotMin} max={slotMax} value={formatTimeInput(slotStart)} onChange={e=>{
              if (!prefillSlot) return;
              const baseDate = new Date(prefillSlot.start);
              const [hh,mm] = e.target.value.split(':');
              const newStart = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), parseInt(hh), parseInt(mm));
              const slotStartLimit = new Date(prefillSlot.start);
              const slotEndLimit = new Date(prefillSlot.end);
              if (newStart < slotStartLimit || newStart >= slotEndLimit) return;
              setSlotStart(newStart);
              if (slotEnd <= newStart) {
                setSlotEnd(slotEndLimit); // ensure end after start
              }
            }} />
          </div>
          <div className="col">
            <label>Slot End (within selected)</label>
            <input type="time" step="300" min={slotMin} max={slotMax} value={formatTimeInput(slotEnd)} onChange={e=>{
              if (!prefillSlot || !slotStart) return;
              const baseDate = new Date(prefillSlot.start);
              const [hh,mm] = e.target.value.split(':');
              const newEnd = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), parseInt(hh), parseInt(mm));
              const slotStartLimit = new Date(prefillSlot.start);
              const slotEndLimit = new Date(prefillSlot.end);
              if (newEnd > slotEndLimit || newEnd <= slotStartLimit || newEnd <= slotStart) return;
              setSlotEnd(newEnd);
            }} />
          </div>
        </div>
      )}
      {prefillSlot && <div className="muted" style={{marginTop:6}}>Body updates automatically when you change times.</div>}
      <label>To</label>
      <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="recipient@example.com" />
      <label>Subject</label>
      <input value={subject} onChange={(e) => setSubject(e.target.value)} />
      <label>Body</label>
      <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
      <div style={{marginTop:10}}>
        <button onClick={handleSend} disabled={loading}>{loading ? "Sending..." : "Send"}</button>
      </div>
      {res && <pre className="result-box">{res}</pre>}
    </section>
  );
}
