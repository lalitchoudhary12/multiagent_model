// import React, { useState } from "react";
// import { readLatestReply, interpretReply } from "../api";

// export default function ReplyReader() {
//   const [reply, setReply] = useState("");
//   const [intent, setIntent] = useState("");

//   const fetchReply = async () => {
//     const res = await readLatestReply();
//     setReply(res.data.body);
//   };

//   const analyzeReply = async () => {
//     const res = await interpretReply(reply);
//     setIntent(JSON.stringify(res.data, null, 2));
//   };

//   return (
//     <section>
//       <h2>3. Read & Analyze Reply</h2>
      
//       <button onClick={fetchReply}>Read Latest Email</button>

//       {reply && (
//         <>
//           <pre className="result-box">{reply}</pre>
//           <button onClick={analyzeReply}>Analyze Reply (Gemini)</button>
//         </>
//       )}

//       {intent && <pre className="result-box">{intent}</pre>}
//     </section>
//   );
// }








import React, { useState } from "react";
import { readLatestReply, interpretReply, aggregateRepliesByThread, threadReplies, createEvent } from "../api";

export default function ReplyReader({ userEmail }) {
  const [reply, setReply] = useState("");
  const [intent, setIntent] = useState("");
  const [loading, setLoading] = useState(false);
  const [aggregate, setAggregate] = useState(null);
  const [report, setReport] = useState(null);
  const [threadDetail, setThreadDetail] = useState(null);
  const [autoStatus, setAutoStatus] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null); // meeting slot details

  const formatEmailReply = (data) => {
    if (typeof data === "string") return data;
    
    let formatted = `📧 Latest Email Reply\n\n`;
    
    if (data.subject) {
      formatted += `📋 Subject: ${data.subject}\n`;
    }
    
    if (data.from) {
      formatted += `👤 From: ${data.from}\n`;
    }
    
    if (data.to) {
      formatted += `📥 To: ${data.to}\n`;
    }
    
    if (data.date) {
      const emailDate = new Date(data.date).toLocaleString();
      formatted += `📅 Date: ${emailDate}\n`;
    }
    
    formatted += `\n📝 Message Content:\n`;
    formatted += `${'─'.repeat(50)}\n`;
    
    if (data.body) {
      // Clean up HTML tags if present
      const cleanBody = data.body.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
      formatted += `${cleanBody}\n`;
    } else if (data.snippet) {
      formatted += `${data.snippet}\n`;
    } else {
      formatted += `(No message content available)\n`;
    }
    
    formatted += `${'─'.repeat(50)}\n`;
    
    if (data.attachments && data.attachments.length > 0) {
      formatted += `\n📎 Attachments:\n`;
      data.attachments.forEach((attachment, index) => {
        formatted += `   ${index + 1}. ${attachment.filename || 'Unknown'} (${attachment.mimeType || 'Unknown type'})\n`;
      });
    }
    
    if (data.labels && data.labels.length > 0) {
      formatted += `\n🏷️ Labels: ${data.labels.join(', ')}\n`;
    }
    
    return formatted;
  };

  const fetchReply = async () => {
    if (!userEmail) return alert("Authenticate & paste your email first.");
    setLoading(true);
    setReply("");
    try {
      const r = await readLatestReply(userEmail);
      const formatted = formatEmailReply(r.data);
      setReply(formatted);
    } catch (err) {
      console.error(err);
      setReply(err?.response?.data || err.message);
    } finally {
      setLoading(false);
    }
  };

  const analyzeReply = async () => {
    if (!reply) return alert("Fetch a reply first.");
    try {
      const r = await interpretReply(reply);
      const formatted = formatAnalysisResult(r.data);
      setIntent(formatted);
    } catch (err) {
      console.error(err);
      setIntent(err?.response?.data || err.message);
    }
  };

  // Extended aggregate formatter to include replied vs pending counts and team-based confirmation rate (fixed attendee logic)
  const formatAggregateAnalytics = (data, detail, organizerEmail) => {
    if (!data || typeof data === 'string') return data;
    const details = data.details || [];

    // Collect attendees from backend, localStorage prefill, and reply senders
    const backendList = Array.isArray(data.attendees) ? data.attendees : [];
    const storedList = (localStorage.getItem('prefill_attendees') || '')
      .split(',').map(s => s.trim()).filter(Boolean);
    const replySenders = (detail?.replies || [])
      .map(r => extractEmail(r.from))
      .filter(Boolean);

    let merged = [...backendList, ...storedList, ...replySenders].filter(Boolean);
    // Exclude organizer
    if (organizerEmail) {
      const orgLC = organizerEmail.toLowerCase();
      merged = merged.filter(a => a.toLowerCase() !== orgLC);
    }
    // Deduplicate (preserve first casing)
    const seen = new Set();
    const attendeesCase = [];
    merged.forEach(a => { const lc = a.toLowerCase(); if (!seen.has(lc)) { seen.add(lc); attendeesCase.push(a); } });

    // Sets for replied + confirm intents
    const repliedSet = new Set();
    const confirmSet = new Set();
    (detail?.replies || []).forEach(r => {
      const email = extractEmail(r.from);
      if (!email) return;
      const lc = email.toLowerCase();
      if (organizerEmail && lc === organizerEmail.toLowerCase()) return; // skip organizer
      repliedSet.add(lc);
      if (r.intent === 'confirm') confirmSet.add(lc);
    });

    const normalizedAttendees = attendeesCase.map(a => a.toLowerCase());
    const repliedAttendees = normalizedAttendees.filter(a => repliedSet.has(a));
    const pendingAttendees = normalizedAttendees.filter(a => !repliedSet.has(a));

    // Derive intents counts constrained to attendee set
    const filterByIntent = (name) => details.filter(d => d.intent === name && normalizedAttendees.includes((extractEmail(d.from) || '').toLowerCase()));
    const confirms = confirmSet.size;
    const declines = filterByIntent('decline').length;
    const tentative = filterByIntent('tentative').length;
    const reschedules = filterByIntent('reschedule').length;
    const unclear = filterByIntent('unclear').length;

    const totalMsgs = repliedAttendees.length; // attendee reply count
    const teamSize = normalizedAttendees.length;

    const pct = (num, den) => den ? Math.min(100, (num / den) * 100).toFixed(1) : '0';
    const confirmPct = pct(confirms, totalMsgs); // confirmations out of replies
    const declinePct = pct(declines, totalMsgs);
    const confirmTeamPct = pct(confirms, teamSize); // confirmations out of team size

    return {
      attendees: attendeesCase,
      totalMsgs,
      confirms, declines, tentative, reschedules, unclear,
      confirmPct, declinePct,
      confirmTeamPct,
      confirmers: Array.from(confirmSet),
      confirmList: filterByIntent('confirm').map(d => extractEmail(d.from)).filter(Boolean),
      declineList: filterByIntent('decline').map(d => extractEmail(d.from)).filter(Boolean),
      tentativeList: filterByIntent('tentative').map(d => extractEmail(d.from)).filter(Boolean),
      rescheduleList: filterByIntent('reschedule').map(d => extractEmail(d.from)).filter(Boolean),
      unclearList: filterByIntent('unclear').map(d => extractEmail(d.from)).filter(Boolean),
      repliedCount: repliedAttendees.length,
      pendingCount: pendingAttendees.length,
      repliedList: repliedAttendees,
      pendingList: pendingAttendees,
      everyoneConfirmed: teamSize > 0 && confirms === teamSize
    };
  };

  const extractEmail = (fromStr) => {
    if (!fromStr) return null;
    const match = fromStr.match(/<([^>]+)>/);
    if (match) return match[1].trim();
    // fallback: simple email pattern
    const m2 = fromStr.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    return m2 ? m2[0] : fromStr.trim();
  };

  // Helper to clean reply body content (strip HTML, decode simple entities, collapse whitespace)
  const cleanReplyBody = (raw) => {
    if (!raw) return '';
    let text = raw;
    // Remove quoted HTML tags
    text = text.replace(/<[^>]*>/g, ' ');
    // Decode basic HTML entities
    text = text
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>');
    // Remove common quoted reply markers (optional)
    text = text.replace(/^>.*$/gm, '').replace(/On .* wrote:/gi, '');
    // Collapse whitespace
    text = text.replace(/\s+/g, ' ').trim();
    return text;
  };

  const fetchThreadAnalytics = async () => {
    if (!userEmail) return alert("Authenticate first");
    const threadId = localStorage.getItem('last_sent_thread');
    if (!threadId) return alert("No stored threadId. Send a mail first.");
    const slotStr = localStorage.getItem('selected_slot');
    if (slotStr) { try { setSelectedSlot(JSON.parse(slotStr)); } catch { /* ignore */ } }
    try {
      const r = await aggregateRepliesByThread(userEmail, threadId);
      const detailRes = await threadReplies(userEmail, threadId);
      setThreadDetail(detailRes.data);
      const formattedReport = formatAggregateAnalytics(r.data, detailRes.data, userEmail);
      setAggregate(r.data);
      setReport(formattedReport);
      evaluateAutoSchedule(r.data, detailRes.data, formattedReport);
    } catch (err) {
      console.error(err);
      setAggregate({ error: err?.response?.data || err.message });
      setReport(null);
    }
  };

  const evaluateAutoSchedule = (agg, detail, formattedReport) => {
    if (!agg || !detail) return;
    const teamPct = parseFloat(formattedReport?.confirmTeamPct || '0');
    const confirmsMembers = (formattedReport?.confirmers || []).length;
    const totalMembers = (formattedReport?.attendees || []).length;
    const proposedReplies = (detail.replies || []).filter(r => (r.intent === 'propose_new_time' || (r.proposed_times && r.proposed_times.length)));
    // Flatten & dedupe proposed times
    const proposedTimesUnique = Array.from(new Set(proposedReplies.flatMap(r => (r.proposed_times || []))));
    const everyoneConfirmed = formattedReport?.everyoneConfirmed;
    setAutoStatus(prev => ({
      percentage: teamPct.toFixed ? teamPct.toFixed(1) : teamPct,
      confirmsMembers,
      totalMembers,
      proposed: proposedReplies,
      proposedTimesUnique,
      everyoneConfirmed,
      scheduled: prev?.scheduled || false,
      event: prev?.event || null
    }));
    if (!(autoStatus?.scheduled) && (everyoneConfirmed || teamPct >= 70)) {
      tryAutoSchedule();
    }
  };

  const tryAutoSchedule = async () => {
    const slotStr = localStorage.getItem('selected_slot');
    const attendeesRaw = localStorage.getItem('prefill_attendees');
    if (!slotStr || !attendeesRaw || !userEmail) return;
    // avoid duplicate scheduling
    if (autoStatus?.scheduled) return;
    try {
      const parsed = JSON.parse(slotStr); // {start,end}
      const attendees = attendeesRaw.split(',').map(s=>s.trim()).filter(Boolean);
      const summary = "Auto Scheduled Meeting";
      const r = await createEvent(userEmail, attendees, summary, parsed.start, parsed.end);
      const eventObj = r.data.event || r.data; // normalize
      setAutoStatus(s => ({ ...s, scheduled: true, event: eventObj }));
    } catch (err) {
      console.error('Auto schedule failed', err);
      setAutoStatus(s => ({ ...s, scheduled: false, error: err?.response?.data || err.message }));
    }
  };

  const formatEventSummary = (evt) => {
    if (!evt) return null;
    const startDT = evt.start?.dateTime || evt.start?.date || '';
    const endDT = evt.end?.dateTime || evt.end?.date || '';
    const startStr = startDT ? new Date(startDT).toLocaleString([], {hour:'2-digit',minute:'2-digit',day:'2-digit',month:'short',year:'numeric'}) : '';
    const endStr = endDT ? new Date(endDT).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '';
    const attendees = (evt.attendees||[]).map(a=>a.email).join(', ');
    return { title: evt.summary, startStr, endStr, attendees, meet: evt.hangoutLink, link: evt.htmlLink };
  };

  const renderScheduledSummary = () => {
    if (!autoStatus?.scheduled || !autoStatus.event) return null;
    const info = formatEventSummary(autoStatus.event);
    if (!info) return null;
    return (
      <div className="scheduled-summary">
        <div className="ss-head">Scheduled Meeting Details</div>
        <div className="ss-line"><span className="ss-label">Title:</span> {info.title}</div>
        <div className="ss-line"><span className="ss-label">Time:</span> {info.startStr} - {info.endStr}</div>
        <div className="ss-line"><span className="ss-label">Attendees:</span> {info.attendees}</div>
        {info.meet && <div className="ss-line"><span className="ss-label">Meet:</span> <a href={info.meet} target="_blank" rel="noreferrer">{info.meet}</a></div>}
        {info.link && <div className="ss-line"><span className="ss-label">Calendar:</span> <a href={info.link} target="_blank" rel="noreferrer">Open</a></div>}
      </div>
    );
  };

  const renderThreadDetails = () => {
    if (!threadDetail) return null;
    const replies = threadDetail.replies || [];
    return (
      <div className="thread-detail">
        <h3 className="td-title">Individual Replies</h3>
        <div className="reply-cards">
          {replies.map(r => {
            const bodyClean = cleanReplyBody(r.body || r.snippet || '');
            return (
              <div key={r.id} className={`reply-card intent-${r.intent}`}> 
                <div className="rc-head">
                  <span className="rc-from">{r.from}</span>
                  <span className="rc-intent">{r.intent}</span>
                </div>
                <div className="rc-body">{bodyClean || '(No message content)'}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // AI analysis formatting helper (re-added after refactor)
  const formatAnalysisResult = (data) => {
    if (typeof data === "string") return data;
    let formatted = `🤖 AI Analysis Results\n\n`;
    if (data.intent) formatted += `🎯 Intent: ${data.intent}\n`;
    if (data.sentiment) {
      const sentimentEmoji = data.sentiment.toLowerCase() === 'positive' ? '😊' : data.sentiment.toLowerCase() === 'negative' ? '😟' : '😐';
      formatted += `${sentimentEmoji} Sentiment: ${data.sentiment}\n`;
    }
    if (data.confidence) {
      const confidenceBar = '█'.repeat(Math.round(data.confidence * 10));
      formatted += `📊 Confidence: ${data.confidence}% ${confidenceBar}\n`;
    }
    if (data.suggestedResponse) formatted += `💡 Suggested Response: ${data.suggestedResponse}\n`;
    if (data.keywords && data.keywords.length) formatted += `🔑 Key Topics: ${data.keywords.join(', ')}\n`;
    if (data.actionRequired !== undefined) formatted += `⚡ Action Required: ${data.actionRequired ? 'Yes' : 'No'}\n`;
    if (data.summary) formatted += `📄 Summary: ${data.summary}\n`;
    return formatted;
  };

  return (
    <section className="card">
      <h2>Read & Analyze Reply</h2>
      <div style={{display:"flex",gap:8}}>
        <button onClick={fetchReply} disabled={loading}>{loading ? "Reading..." : "Read Latest Email"}</button>
        <button onClick={analyzeReply} disabled={!reply}>Analyze Reply</button>
        <button onClick={fetchThreadAnalytics}>This Thread Analytics</button>
      </div>

      {reply && <pre className="result-box">{reply}</pre>}
      {intent && <pre className="result-box">{intent}</pre>}
      {report && !report.error && (
        <div className="analytics">
          {selectedSlot && (
            <div className="meeting-header">
              <div className="mh-line"><span className="mh-label">Meeting Slot:</span> {new Date(selectedSlot.start).toLocaleDateString()} | {new Date(selectedSlot.start).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} - {new Date(selectedSlot.end).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</div>
              <div className="mh-line"><span className="mh-label">Team Members:</span> {report.attendees.join(', ')}</div>
            </div>
          )}
          <h3 style={{marginTop:0}}>Team Reply Analytics</h3>
          <div className="analytics-grid">
            <div className="stat-card"><div className="stat-label">Members</div><div className="stat-value">{report.attendees.length}</div></div>
            <div className="stat-card ok"><div className="stat-label">Confirm (Team)</div><div className="stat-value">{(report.confirmers||[]).length} ({report.confirmTeamPct}%)</div></div>
            <div className="stat-card err"><div className="stat-label">Decline</div><div className="stat-value">{report.declines} ({report.declinePct}%)</div></div>
            <div className="stat-card warn"><div className="stat-label">Tentative</div><div className="stat-value">{report.tentative}</div></div>
            <div className="stat-card"><div className="stat-label">Reschedule</div><div className="stat-value">{report.reschedules}</div></div>
            <div className="stat-card"><div className="stat-label">Unclear</div><div className="stat-value">{report.unclear}</div></div>
            <div className="stat-card"><div className="stat-label">Replied</div><div className="stat-value">{report.repliedCount}</div></div>
            <div className="stat-card"><div className="stat-label">Pending</div><div className="stat-value">{report.pendingCount}</div></div>
          </div>

          <div className="resp-chips">
            <div className="mh-line"><span className="mh-label">Replied:</span> {report.repliedCount ? report.repliedList.map(a => <span className="chip chip-replied" key={`r-${a}`}>{a}</span>) : 'None'}</div>
            <div className="mh-line"><span className="mh-label">Pending:</span> {report.pendingList && report.pendingList.length ? report.pendingList.map(a => <span className="chip chip-pending" key={`p-${a}`}>{a}</span>) : 'None'}</div>
          </div>

          <div className="attendees-line">Attendees Queried: {report.attendees.join(', ')}</div>
          {autoStatus && (
            <div className="auto-status">
              <div className="auto-line">Confirmation Rate: <strong>{autoStatus.percentage}%</strong> ({autoStatus.confirmsMembers}/{autoStatus.totalMembers})</div>
              {autoStatus.everyoneConfirmed ? (
                <div className="auto-success">Everyone confirmed. Meeting scheduled ✅</div>
              ) : autoStatus.scheduled ? (
                <div className="auto-success">Meeting scheduled (≥70% confirmed) ✅</div>
              ) : autoStatus.percentage >= 70 ? (
                <div className="auto-pending">Attempting auto schedule...</div>
              ) : (
                <div className="auto-warn">Less than 70% confirmed. Not scheduling.</div>
              )}
              {!autoStatus.scheduled && autoStatus.proposedTimesUnique && autoStatus.proposedTimesUnique.length > 0 && (
                <div className="alt-section">
                  <div className="alt-title">Proposed Alternative Slots:</div>
                  <div className="alt-times">
                    {autoStatus.proposedTimesUnique.map(t => (
                      <span className="alt-chip" key={t}>{new Date(t).toLocaleDateString()} {new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>
                    ))}
                  </div>
                </div>
              )}
              {autoStatus.event && (
                <pre className="result-box" style={{marginTop:10}}>{JSON.stringify(autoStatus.event, null, 2)}</pre>
              )}
            </div>
          )}
        </div>
      )}
      {aggregate && !report && <pre className="result-box">{typeof aggregate === 'string' ? aggregate : JSON.stringify(aggregate, null, 2)}</pre>}
      {renderThreadDetails()}
      {renderScheduledSummary()}
    </section>
  );
}
