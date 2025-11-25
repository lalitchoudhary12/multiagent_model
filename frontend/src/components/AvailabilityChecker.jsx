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
import { checkAvailability } from "../api"; // removed sendMail auto usage
import { FiClock, FiUsers, FiLayers } from 'react-icons/fi';

export default function AvailabilityChecker({ userEmail, onSelectSlot, setProgress, setActiveSection }) {
  const [attendeesText, setAttendeesText] = useState("");
  const [date, setDate] = useState(new Date());
  const [duration, setDuration] = useState(30);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedSegmentKey, setSelectedSegmentKey] = useState(null);
  const [selectedWholeSlotKey, setSelectedWholeSlotKey] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null);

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

  const handleSegmentSelect = (seg, key) => {
    setSelectedSegmentKey(key);
    setSelectedWholeSlotKey(null);
    setSelectedSlot(seg);
    onSelectSlot && onSelectSlot(seg);
    if (setProgress) setProgress(p=>({...p, slotChosen:true}));
    const attendees = attendeesText.split(',').map(s=>s.trim()).filter(Boolean);
    if (attendees.length) localStorage.setItem('prefill_attendees', attendees.join(','));
  };

  const handleWholeSlotSelect = (slot,i) => {
    const key = `whole-${i}`;
    setSelectedWholeSlotKey(key);
    setSelectedSegmentKey(null);
    setSelectedSlot(slot);
    onSelectSlot && onSelectSlot(slot);
    if (setProgress) setProgress(p=>({...p, slotChosen:true}));
    const attendees = attendeesText.split(',').map(s=>s.trim()).filter(Boolean);
    if (attendees.length) localStorage.setItem('prefill_attendees', attendees.join(','));
  };

  const clearSelection = () => {
    setSelectedSegmentKey(null);
    setSelectedWholeSlotKey(null);
    setSelectedSlot(null);
  };

  const renderCommon = () => {
    if (!result || result.error) return null;
    if (!result.common_free.length) return <div className="warn">No common slot ≥ {duration} min.</div>;
    return (
      <div className="slot-grid enhanced-slots">
        {result.common_free.map((c,i)=>{
          const slotStart = new Date(c.start);
          const slotEnd = new Date(c.end);
          const totalMin = Math.round((slotEnd - slotStart)/60000);
          const segs = [];
          let cursor = new Date(slotStart.getTime());
          while (cursor.getTime() + duration*60000 <= slotEnd.getTime()+1) {
            const segEnd = new Date(cursor.getTime() + duration*60000);
            if (segEnd > slotEnd) break;
            segs.push({ start: new Date(cursor), end: segEnd });
            cursor = segEnd;
          }
          const wholeSelected = selectedWholeSlotKey === `whole-${i}`;
          return (
            <div
              key={i}
              className={`slot-card slot-card-pro${wholeSelected? ' selected':''}`}
              onClick={(e)=> { if (e.target.closest('.segment-pill')) return; handleWholeSlotSelect(c,i); }}
            >
              <div className="slot-top-line">
                <span className="slot-index">#{i+1}</span>
                <span className="slot-range">{slotStart.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} – {slotEnd.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>
                <span className="slot-length">{totalMin}m</span>
              </div>
              <div className="slot-divider" />
              <div className="slot-segs-wrapper">
                {segs.length ? segs.map((s,j)=> {
                  const key = `${i}-${j}`;
                  const selected = selectedSegmentKey === key;
                  return (
                    <button
                      type="button"
                      key={key}
                      className={`segment-pill pro-pill${selected? ' selected':''}`}
                      title={`Use ${new Date(s.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} - ${new Date(s.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}`}
                      onClick={()=> handleSegmentSelect(s, key)}
                    >{new Date(s.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}–{new Date(s.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</button>
                  );
                }) : <div className="no-segs muted">Single segment equals chosen duration.</div>}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderAttendees = () => {
    if (!result || result.error) return null;
    return (
      <div className="attendee-grid">
        {result.attendees.map(a => {
          const busyPct = a.summary.busyPercent;
          return (
            <div key={a.email} className="attendee-card">
              <div className="attendee-head">
                <span className="attendee-email">{a.email}</span>
                <span className="attendee-busy">{busyPct}% busy</span>
              </div>
              <div className="busy-bar"><div className="busy-fill" style={{width: busyPct + '%'}} /></div>
              <div className="attendee-blocks">
                <div className="block-group">
                  <div className="block-label">Busy</div>
                  <div className="chips">
                    {a.busy.length ? a.busy.map((b,i)=>(
                      <span key={i} className="chip busy-chip">{new Date(b.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}–{new Date(b.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>
                    )) : <span className="chip none-chip">None</span>}
                  </div>
                </div>
                <div className="block-group">
                  <div className="block-label">Free</div>
                  <div className="chips">
                    {a.free.length ? a.free.map((f,i)=>(
                      <span key={i} className="chip free-chip">{new Date(f.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}–{new Date(f.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>
                    )) : <span className="chip none-chip">None</span>}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderSummary = () => {
    if (!result || result.error) return null;
    const totalCommon = result.common_free.length;
    const earliest = totalCommon ? new Date(result.common_free[0].start) : null;
    return (
      <div className="availability-summary">
        <div className="summary-item"><FiUsers /> <strong>{result.attendees.length}</strong><span>Attendees</span></div>
        <div className="summary-item"><FiLayers /> <strong>{totalCommon}</strong><span>Common Slots ≥ {duration}m</span></div>
        <div className="summary-item"><FiClock /> <strong>{duration}m</strong><span>Meeting Duration</span></div>
        {earliest && (
          <div className="summary-item">
            <FiClock /> <strong>{earliest.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</strong><span>Earliest Common Start</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="card availability-card">
      <h2>Multi-Person Availability</h2>
      <div className="availability-inputs">
        <div className="row">
          <div className="col">
            <label>Attendees (comma separated)</label>
            <input value={attendeesText} onChange={e=>setAttendeesText(e.target.value)} placeholder="a@gmail.com, b@gmail.com" />
          </div>
          <div className="col mini-col">
            <label>Date</label>
            <DatePicker selected={date} onChange={setDate} dateFormat="yyyy-MM-dd" />
          </div>
          <div className="col mini-col">
            <label>Duration (min)</label>
            <input type="number" value={duration} onChange={e=>setDuration(parseInt(e.target.value)||30)} />
          </div>
          <div className="col action-col">
            <label>&nbsp;</label>
            <button onClick={handleCheck} disabled={loading}>{loading? 'Checking...' : 'Check'}</button>
          </div>
        </div>
      </div>

      {result && result.error && <pre className="result-box error-box">{String(result.error)}</pre>}
      {renderSummary()}
      {renderAttendees()}
      {result && !result.error && <h4 className="common-title">Common Free Slots</h4>}
      {renderCommon()}

      {selectedSlot && (
        <div className="selected-slot-card">
          <div className="sel-head">Selected Slot</div>
          <div className="sel-body">
            <div className="sel-time">
              <div className="sel-date">{new Date(selectedSlot.start).toLocaleDateString()}</div>
              <div className="sel-range">{new Date(selectedSlot.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} – {new Date(selectedSlot.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</div>
              <div className="sel-len">{Math.round((new Date(selectedSlot.end) - new Date(selectedSlot.start))/60000)}m</div>
            </div>
            <div className="sel-extra">
              <div className="sel-attendees">To: {attendeesText || localStorage.getItem('prefill_attendees') || '—'}</div>
            </div>
          </div>
          <div className="sel-actions">
            <button className="proceed-btn" onClick={()=> setActiveSection && setActiveSection('mail')}>Proceed to Mail</button>
            <button className="clear-btn" onClick={clearSelection}>Change Selection</button>
          </div>
        </div>
      )}
    </section>
  );
}
